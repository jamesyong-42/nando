/**
 * The comments, on this computer: each a record (`.editor/comments/<number>.json`) and,
 * beside it, its account in words for whoever is to act on it (`<number>.md`,
 * lib/comment-text.ts). They are the editor's own and never part of the site: the folder
 * is not in the repository, and publishing does not know of it.
 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'astro/zod';
import { comment as shape, draft, type Comment, type Message } from '../lib/comment-schema.ts';
import { classesOf, commentText, filesOf, type Found, type Known } from '../lib/comment-text.ts';
import { nextId } from '../lib/comments.ts';
import { Refused } from './store.ts';

/** How many places of each kind a class name is shown at. */
const PLACES = 3;
/** Names too common to say anything of where an element is. */
const DULL = new Set(['on', 'is', 'in', 'at', 'a', 'i']);

const numbered = (name: string) => /^(\d+)\.json$/.exec(name)?.[1];

function git(root: string, ...args: string[]): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile('git', args, { cwd: root, encoding: 'utf8' }, (error, out) =>
      resolve(error ? undefined : out.trim()),
    );
  });
}

async function walk(folder: string, into: string[] = []): Promise<string[]> {
  if (!existsSync(folder)) return into;
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) await walk(file, into);
    else if (/\.(astro|css|ts)$/.test(entry.name) && !/\.(test|d)\.ts$/.test(entry.name)) {
      into.push(file);
    }
  }
  return into;
}

export class Comments {
  readonly root: string;
  readonly folder: string;
  readonly trash: string;
  /** The source's lines, read once per change of a file. */
  private readonly lines = new Map<string, { at: number; lines: string[] }>();

  constructor(root: string) {
    this.root = root;
    this.folder = path.join(root, '.editor/comments');
    this.trash = path.join(root, '.editor/trash/comments');
  }

  private file(id: number, ending = 'json') {
    return path.join(this.folder, `${id}.${ending}`);
  }

  private async ids(folder: string): Promise<number[]> {
    if (!existsSync(folder)) return [];
    return (await readdir(folder))
      .map(numbered)
      .filter((id): id is string => id !== undefined)
      .map(Number)
      .sort((a, b) => a - b);
  }

  async read(id: number): Promise<Comment> {
    if (!Number.isInteger(id) || !existsSync(this.file(id))) {
      throw new Refused(`There is no comment ${id}.`, 404);
    }
    const kept = shape.safeParse(JSON.parse(await readFile(this.file(id), 'utf8')));
    if (!kept.success) throw new Refused(`Comment ${id} cannot be read: ${told(kept.error)}`, 500);
    return kept.data;
  }

  /** Every comment, the first made first. One that cannot be read is left out. */
  async list(): Promise<Comment[]> {
    const all: Comment[] = [];
    for (const id of await this.ids(this.folder)) {
      try {
        all.push(await this.read(id));
      } catch {
        // A file someone has changed by hand: the others are still listed.
      }
    }
    return all;
  }

  private check(value: unknown) {
    const asked = draft.safeParse(value);
    if (!asked.success) throw new Refused(`That is not a comment: ${told(asked.error)}`, 400);
    return asked.data;
  }

  async create(value: unknown, now = new Date()): Promise<Comment> {
    const { frame, marks, status } = this.check(value);
    // A number is never given twice, not after a comment has been removed either.
    const id = nextId([...(await this.ids(this.folder)), ...(await this.ids(this.trash))]);
    const made: Comment = {
      id,
      status: status ?? 'open',
      made: now.toISOString(),
      frame,
      marks,
      thread: [],
    };
    await this.write(made);
    return made;
  }

  async update(id: number, value: unknown, now = new Date()): Promise<Comment> {
    const old = await this.read(id);
    const { frame, marks, status } = this.check(value);
    const at = now.toISOString();
    // New marks on a comment that was done are something still wanted: it is open again.
    const again = old.status === 'done' && status === undefined;
    const next: Comment = {
      ...old,
      status: again ? 'open' : (status ?? old.status),
      edited: at,
      frame,
      marks,
      thread: again
        ? [...old.thread, { by: 'person', at, text: 'The marks were changed.', does: 'reopened' }]
        : old.thread,
    };
    await this.write(next);
    return next;
  }

  /**
   * Adds a word to a comment's thread. The agent's `done` closes the comment with what it
   * has done; a word from the person on a comment that is done opens it again.
   */
  async say(
    id: number,
    text: string,
    by: Message['by'],
    does?: 'done',
    now = new Date(),
  ): Promise<Comment> {
    const old = await this.read(id);
    const said = text.trim();
    if (said === '' && does === undefined) throw new Refused('Say something first.', 400);
    if (said.length > 4000) throw new Refused('That is too long for one message.', 413);
    const acts = does ?? (by === 'person' && old.status === 'done' ? 'reopened' : undefined);
    const next: Comment = {
      ...old,
      status: acts === 'done' ? 'done' : acts === 'reopened' ? 'open' : old.status,
      thread: [
        ...old.thread,
        { by, at: now.toISOString(), text: said, ...(acts ? { does: acts } : {}) },
      ],
    };
    await this.write(next);
    return next;
  }

  /** Marks a comment done, or opens it again, without a word: the thread still says who and when. */
  async setStatus(
    id: number,
    status: Comment['status'],
    by: Message['by'] = 'person',
    now = new Date(),
  ): Promise<Comment> {
    const old = await this.read(id);
    if (old.status === status) return old;
    const does = status === 'done' ? 'done' : 'reopened';
    const next: Comment = {
      ...old,
      status,
      thread: [...old.thread, { by, at: now.toISOString(), text: '', does }],
    };
    await this.write(next);
    return next;
  }

  /** Takes a comment off the list: its files go to the trash (`.editor/trash/comments`). */
  async remove(id: number): Promise<void> {
    await this.read(id);
    await mkdir(this.trash, { recursive: true });
    for (const ending of ['json', 'md']) {
      const file = this.file(id, ending);
      if (existsSync(file)) await rename(file, path.join(this.trash, `${id}.${ending}`));
    }
  }

  private async write(comment: Comment) {
    await mkdir(this.folder, { recursive: true });
    await writeFile(this.file(comment.id), JSON.stringify(comment, null, 2) + '\n');
    await writeFile(this.file(comment.id, 'md'), await this.text(comment));
  }

  /** A comment's account in words, written afresh from the content and the code as they are now. */
  async text(comment: Comment): Promise<string> {
    return commentText(comment, await this.known(comment));
  }

  /** The accounts of every comment that is still open, one after another. */
  async openText(): Promise<string> {
    const open = (await this.list()).filter((comment) => comment.status === 'open');
    if (open.length === 0) return 'There are no open comments.\n';
    const texts = await Promise.all(open.map((comment) => this.text(comment)));
    return texts.join('\n---\n\n');
  }

  private async known(comment: Comment): Promise<Known> {
    const files: Record<string, unknown> = {};
    for (const file of filesOf(comment)) {
      try {
        files[file] = JSON.parse(await readFile(path.join(this.root, file), 'utf8')) as unknown;
      } catch {
        // A page that is no longer there: the comment says what it said.
      }
    }
    const commit = await git(this.root, 'log', '-1', '--format=%h %s');
    return { files, classes: await this.find(classesOf(comment)), commit };
  }

  private async source(file: string): Promise<string[]> {
    const { mtimeMs } = await stat(file);
    const kept = this.lines.get(file);
    if (kept?.at === mtimeMs) return kept.lines;
    const lines = (await readFile(file, 'utf8')).split('\n');
    this.lines.set(file, { at: mtimeMs, lines });
    return lines;
  }

  /** Where class names are in the site's source: its markup, its styles, its scripts. */
  async find(names: readonly string[]): Promise<Record<string, Found>> {
    const wanted = names.filter((name) => /^[\w-]{3,}$/.test(name) && !DULL.has(name));
    const found: Record<string, Found> = {};
    if (wanted.length === 0) return found;
    const files = (await walk(path.join(this.root, 'src'))).sort();
    const tests = wanted.map((name) => ({
      name,
      word: new RegExp(`(?<![\\w-])${name}(?![\\w-])`),
      // A rule of its own comes before a mention in another's selector.
      rule: new RegExp(`^\\s*\\.${name}(?![\\w-])`),
    }));
    const firsts = new Map<string, string[]>();
    for (const file of files) {
      const lines = await this.source(file);
      const from = path.relative(this.root, file);
      const kind = file.endsWith('.astro')
        ? 'markup'
        : file.endsWith('.css')
          ? 'styles'
          : 'scripts';
      lines.forEach((line, index) => {
        for (const { name, word, rule } of tests) {
          if (!word.test(line)) continue;
          if (kind === 'scripts' && !/['"`]/.test(line)) continue;
          const entry = (found[name] ??= { markup: [], styles: [], scripts: [] });
          const place = `${from}:${index + 1}`;
          const own =
            kind === 'styles' ? rule.test(line) : kind === 'markup' && line.includes('class');
          if (own) {
            const key = `${name}|${kind}`;
            firsts.set(key, [...(firsts.get(key) ?? []), place]);
          } else entry[kind].push(place);
        }
      });
    }
    for (const [name, entry] of Object.entries(found)) {
      for (const kind of ['markup', 'styles', 'scripts'] as const) {
        const first = firsts.get(`${name}|${kind}`) ?? [];
        entry[kind] = [...first, ...entry[kind]].slice(0, PLACES);
      }
    }
    return found;
  }
}

function told(error: z.ZodError): string {
  const [issue] = error.issues;
  return issue ? `${issue.path.join('.') || 'it'}: ${issue.message}` : 'it is not as it should be';
}
