/**
 * The editor's hands on the content: it reads and writes the same files a developer
 * edits (src/content/projects/*.json, src/data/images.json, src/data/home.json), checks
 * every write against the site's own schema, and formats it as Prettier would, so that
 * a page saved from the editor is a file like any other in the repository.
 */
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'astro/zod';
import * as prettier from 'prettier';
import * as schema from '../../src/lib/schema.ts';
import { mediaIn, newProject, withKey } from '../lib/document.ts';
import { slugOk } from '../lib/names.ts';
import { SIDE_WORKS } from '../../src/lib/works.ts';

/** What was asked cannot be done; the message is for the person editing. */
export class Refused extends Error {
  readonly status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}

/** The data files the editor changes, and the schema each is held to. */
const DATA = {
  home: schema.home,
  identity: schema.identity,
  contact: schema.contact,
  works: schema.works,
  effects: schema.effects,
  colours: schema.colours,
};

export interface Listed {
  slug: string;
  title: string;
  order: number;
  /** Switched off in the gallery (`off` in home.json): it has no page on the site. */
  off?: true;
}

type Json = Record<string, unknown>;

/** Whom the gallery's cards and rows lead to, those put aside too, and whom it has switched off. */
const named = (home: z.infer<typeof schema.home>) => [
  ...[home, home.aside]
    .flatMap((part) => [...(part?.featured ?? []), ...(part?.archive ?? [])])
    .map((link) => link.project),
  ...(home.off ?? []),
];

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export class Store {
  readonly root: string;
  readonly projects: string;
  readonly data: string;
  readonly trash: string;

  constructor(root: string) {
    this.root = root;
    this.projects = path.join(root, 'src/content/projects');
    this.data = path.join(root, 'src/data');
    this.trash = path.join(root, '.editor/trash');
  }

  private file(slug: string) {
    if (!slugOk(slug)) throw new Refused(`“${slug}” cannot be a page's address.`, 400);
    return path.join(this.projects, `${slug}.json`);
  }

  private async json(file: string): Promise<unknown> {
    return JSON.parse(await readFile(file, 'utf8')) as unknown;
  }

  /** Writes `value` as Prettier formats it. False if the file already said the same. */
  private async put(file: string, value: unknown): Promise<boolean> {
    const options = (await prettier.resolveConfig(file)) ?? {};
    const text = await prettier.format(JSON.stringify(value, null, 2), {
      ...options,
      filepath: file,
    });
    const before = existsSync(file) ? await readFile(file, 'utf8') : undefined;
    if (before === text) return false;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
    return true;
  }

  /** Moves a file out of the site, to where it can be found again (`.editor/trash`). */
  async discard(file: string, stamp = new Date().toISOString().replaceAll(/[:.]/g, '-')) {
    const to = path.join(this.trash, stamp, path.relative(this.root, file));
    await mkdir(path.dirname(to), { recursive: true });
    await rename(file, to);
    return to;
  }

  async slugs(): Promise<string[]> {
    const names = await readdir(this.projects);
    return names.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
  }

  /** The case studies, in their reading order. */
  async list(): Promise<Listed[]> {
    const listed: Listed[] = [];
    const home = await this.json(path.join(this.data, 'home.json'));
    const off = isObject(home) && Array.isArray(home.off) ? home.off : [];
    for (const slug of await this.slugs()) {
      const doc = await this.json(this.file(slug));
      if (!isObject(doc)) continue;
      listed.push({
        slug,
        title: typeof doc.title === 'string' ? doc.title : slug,
        order: typeof doc.order === 'number' ? doc.order : Number.MAX_SAFE_INTEGER,
        ...(off.includes(slug) ? { off: true } : {}),
      });
    }
    return listed.sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug));
  }

  /** A project's file, as it is written (not as the schema fills it in). */
  async read(slug: string): Promise<unknown> {
    const file = this.file(slug);
    if (!existsSync(file)) throw new Refused(`There is no page “${slug}”.`, 404);
    return this.json(file);
  }

  /** Saves a project, if the site's schema accepts it. */
  async write(slug: string, doc: unknown): Promise<boolean> {
    const file = this.file(slug);
    if (!existsSync(file)) throw new Refused(`There is no page “${slug}”.`, 404);
    const result = schema.project.safeParse(doc);
    if (!result.success) throw new Refused(z.prettifyError(result.error));
    return this.put(file, doc);
  }

  async create(slug: string, title: string): Promise<void> {
    const file = this.file(slug);
    if (existsSync(file)) throw new Refused(`There is already a page at /${slug}/.`, 409);
    if (!title.trim()) throw new Refused('A page needs a title.');
    const count = (await this.slugs()).length;
    await this.put(file, newProject(title.trim(), count + 1));
  }

  /** Gives every project its place in `slugs`, which must name each of them once. */
  async reorder(slugs: readonly string[]): Promise<void> {
    const known = await this.slugs();
    if (slugs.length !== known.length || !known.every((slug) => slugs.includes(slug))) {
      throw new Refused('The order must name every page once.', 400);
    }
    for (const [index, slug] of slugs.entries()) {
      const doc = await this.read(slug);
      if (isObject(doc) && doc.order !== index + 1) {
        await this.put(this.file(slug), { ...doc, order: index + 1 });
      }
    }
  }

  /**
   * Takes a project off the site: its file goes to the trash, the others close the gap
   * in the order, and the home gallery lets go of its cards and rows.
   */
  async remove(slug: string): Promise<void> {
    const file = this.file(slug);
    if (!existsSync(file)) throw new Refused(`There is no page “${slug}”.`, 404);
    const homeFile = path.join(this.data, 'home.json');
    const home = await this.json(homeFile);
    if (isObject(home)) {
      const without = (list: unknown) =>
        Array.isArray(list)
          ? list.filter((entry) => !(isObject(entry) && entry.project === slug))
          : list;
      const next: Json = {
        ...home,
        featured: without(home.featured),
        archive: without(home.archive),
      };
      if (isObject(home.aside)) {
        next.aside = {
          featured: without(home.aside.featured),
          archive: without(home.aside.archive),
        };
      }
      if (Array.isArray(home.off)) next.off = home.off.filter((other) => other !== slug);
      if (JSON.stringify(next) !== JSON.stringify(home)) {
        if (!schema.home.safeParse(next).success) {
          throw new Refused(
            'This page is the only one featured in the home gallery, which needs at least one.',
          );
        }
        await this.put(homeFile, next);
      }
    }
    const identityFile = path.join(this.data, 'identity.json');
    const identity = await this.json(identityFile);
    if (isObject(identity) && isObject(identity.work) && identity.work.page === slug) {
      // The menu's link goes back to the gallery.
      await this.put(identityFile, {
        ...identity,
        work: withKey(identity.work, 'page', undefined),
      });
    }
    await this.discard(file);
    await this.reorder((await this.list()).map((entry) => entry.slug));
  }

  /** One of the site's data files (the gallery, the opening, the contact page, the side works), as written. */
  async readData(name: string): Promise<unknown> {
    if (!(name in DATA)) throw new Refused(`There is no “${name}” to edit.`, 404);
    return this.json(path.join(this.data, `${name}.json`));
  }

  /** Saves one of the site's data files, if the site's schema accepts it. */
  async writeData(name: string, value: unknown): Promise<boolean> {
    const shape = DATA[name as keyof typeof DATA] as z.ZodType | undefined;
    if (!shape) throw new Refused(`There is no “${name}” to edit.`, 404);
    const result = shape.safeParse(value);
    if (!result.success) throw new Refused(z.prettifyError(result.error));
    if (name === 'home') {
      const known = await this.slugs();
      const lost = named(result.data as z.infer<typeof schema.home>).find(
        (project) => !known.includes(project),
      );
      if (lost) throw new Refused(`The gallery cannot link to a page that is not there: ${lost}`);
    }
    return this.put(path.join(this.data, `${name}.json`), value);
  }

  /** Records pictures' sizes and renditions in src/data/images.json. */
  async recordImages(entries: Record<string, unknown>): Promise<void> {
    const file = path.join(this.data, 'images.json');
    const images = await this.json(file);
    const next = { ...(isObject(images) ? images : {}), ...entries };
    const result = schema.images.safeParse(next);
    if (!result.success) throw new Refused(z.prettifyError(result.error));
    await this.put(file, next);
  }

  /** Every `/media/…` path the site's content refers to, and what refers to each. */
  async references(): Promise<Map<string, string[]>> {
    const found = new Map<string, string[]>();
    const note = (value: unknown, origin: string) => {
      for (const media of mediaIn(value)) found.set(media, [...(found.get(media) ?? []), origin]);
    };
    for (const slug of await this.slugs()) note(await this.read(slug), `${slug}.json`);
    for (const name of ['home.json', 'identity.json', 'contact.json', 'works.json']) {
      note(await this.json(path.join(this.data, name)), name);
    }
    return found;
  }

  /**
   * What would stop the site from building or leave a page with a hole in it. Empty
   * when the content is fit to publish.
   */
  async problems(): Promise<string[]> {
    const problems: string[] = [];
    const orders: number[] = [];
    const slugs = await this.slugs();
    for (const slug of slugs) {
      const result = schema.project.safeParse(await this.read(slug));
      if (result.success) orders.push(result.data.order);
      else problems.push(`${slug}: ${z.prettifyError(result.error)}`);
    }
    orders.sort((a, b) => a - b);
    if (orders.some((order, index) => order !== index + 1)) {
      problems.push('The pages are not numbered 1, 2, 3… in order.');
    }
    // The file of a film that is on Vimeo may not have arrived yet: its page plays it from
    // there until then.
    const awaited = new Set<string>();
    for (const slug of slugs) {
      const doc = await this.read(slug);
      const panels = isObject(doc) && Array.isArray(doc.panels) ? doc.panels : [];
      for (const item of panels) {
        const film = isObject(item) && item.type === 'film' && typeof item.vimeo === 'string';
        if (film && typeof item.src === 'string') {
          awaited.add(item.src);
        }
      }
    }
    for (const [media, origins] of await this.references()) {
      if (!awaited.has(media) && !existsSync(path.join(this.root, 'public', media))) {
        problems.push(`${origins[0] ?? 'A page'} shows a file that is missing: ${media}`);
      }
    }
    const home = schema.home.safeParse(await this.json(path.join(this.data, 'home.json')));
    if (home.success) {
      for (const project of new Set(named(home.data))) {
        if (!slugs.includes(project)) {
          problems.push(`The home gallery links to a page that is gone: ${project}`);
        }
      }
      const identity = schema.identity.safeParse(await this.readData('identity'));
      const leadsTo = identity.data?.work.page;
      const gone = leadsTo && (!slugs.includes(leadsTo) || home.data.off?.includes(leadsTo));
      // (The side works are there once there is one, and until then the link knows.)
      if (gone && leadsTo !== SIDE_WORKS) {
        problems.push(`The menu's link leads to a page that is not on the site: ${leadsTo}`);
      }
    } else problems.push(`home.json: ${z.prettifyError(home.error)}`);
    return problems;
  }

  /**
   * Media the site no longer shows: entries of images.json that no page uses, and files
   * in `public/media/projects` that nothing refers to. With `apply`, the entries are
   * removed and the files moved to the trash. What the source archive lists stays.
   */
  async sweep(apply: boolean): Promise<string[]> {
    const used = new Set((await this.references()).keys());
    const imagesFile = path.join(this.data, 'images.json');
    const images = await this.json(imagesFile);
    const kept: Json = {};
    const gone: string[] = [];
    if (isObject(images)) {
      for (const [image, details] of Object.entries(images)) {
        if (!used.has(image)) {
          gone.push(`images.json: ${image}`);
          continue;
        }
        kept[image] = details;
        if (isObject(details) && typeof details.small === 'string') used.add(details.small);
      }
      if (apply && gone.length > 0) await this.put(imagesFile, kept);
    }
    const archive = path.join(this.root, 'media-sources/index.json');
    if (existsSync(archive)) {
      const walk = (value: unknown) => {
        if (typeof value === 'string') {
          if (value.startsWith('/media/')) used.add(value);
          if (value.startsWith('public/media/')) used.add(value.slice('public'.length));
        } else if (Array.isArray(value)) value.forEach(walk);
        else if (isObject(value)) Object.values(value).forEach(walk);
      };
      walk(await this.json(archive));
    }
    const base = path.join(this.root, 'public');
    const folder = path.join(base, 'media/projects');
    if (!existsSync(folder)) return gone;
    const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
    const entries = await readdir(folder, { recursive: true, withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.')) continue;
      const file = path.join(entry.parentPath, entry.name);
      const media = '/' + path.relative(base, file).split(path.sep).join('/');
      if (used.has(media)) continue;
      gone.push(media);
      if (apply) {
        await this.discard(file, stamp);
        // A folder that held nothing else goes with it.
        for (let dir = path.dirname(file); dir !== folder; dir = path.dirname(dir)) {
          if ((await readdir(dir)).length > 0) break;
          await rmdir(dir);
        }
      }
    }
    return gone;
  }
}
