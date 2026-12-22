import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { draft } from '../lib/comment-fixture.ts';
import { Comments } from './comments.ts';
import { Refused } from './store.ts';

let root: string;
let comments: Comments;

const write = (file: string, text: string) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
};
const kept = (file: string) => path.join(root, '.editor/comments', file);

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'comments-'));
  comments = new Comments(root);
  write(
    'src/content/projects/one.json',
    JSON.stringify({ title: 'One', panels: [{ type: 'image', src: '/media/a.webp' }] }),
  );
  write('src/components/Artwork.astro', '<div>\n<picture class:list={["artwork", { cropped }]}>\n');
  write('src/styles/media.css', '.other .artwork {\n}\n.artwork {\n  display: block;\n}\n');
  write('src/scripts/cards.ts', 'const q = ".artwork img";\nconst artwork = 1;\n');
  write('src/scripts/cards.test.ts', 'const q = ".artwork";\n');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the comments', () => {
  it('keeps a comment as a record and as its account in words', async () => {
    const made = await comments.create(draft, new Date('2026-12-22T10:00:00Z'));
    expect(made).toMatchObject({ id: 1, status: 'open', made: '2026-12-22T10:00:00.000Z' });
    expect(JSON.parse(readFileSync(kept('1.json'), 'utf8'))).toEqual(made);
    const text = readFileSync(kept('1.md'), 'utf8');
    expect(text).toContain('# Comment 1 on');
    // The content's own value, read as the text is written.
    expect(text).toContain('`panels[0]` now says: `{"type":"image","src":"/media/a.webp"}`');
    expect(await comments.list()).toEqual([made]);
  });

  it('changes a comment and keeps when it was made', async () => {
    const made = await comments.create(draft, new Date('2026-12-22T10:00:00Z'));
    const [first] = draft.marks;
    const next = await comments.update(
      made.id,
      { ...draft, marks: [first] },
      new Date('2026-12-22T11:00:00Z'),
    );
    expect(next).toMatchObject({ id: 1, made: made.made, edited: '2026-12-22T11:00:00.000Z' });
    expect(next.marks).toHaveLength(1);
    expect((await comments.setStatus(1, 'done')).status).toBe('done');
    expect(readFileSync(kept('1.md'), 'utf8')).toContain('- Status: done');
    expect(await comments.openText()).toBe('There are no open comments.\n');
  });

  it('keeps a thread: the agent marks it done with what it did, and a word from the person opens it again', async () => {
    const { id } = await comments.create(draft);
    const asked = await comments.say(
      id,
      ' Which line? ',
      'agent',
      undefined,
      new Date('2026-12-22T11:00:00Z'),
    );
    expect(asked.status).toBe('open');
    expect(asked.thread).toEqual([
      { by: 'agent', at: '2026-12-22T11:00:00.000Z', text: 'Which line?' },
    ]);
    // A word from the person on an open comment is only a word.
    expect((await comments.say(id, 'The yellow one.', 'person')).status).toBe('open');

    const done = await comments.say(id, 'Made it 20% larger.', 'agent', 'done');
    expect(done.status).toBe('done');
    expect(done.thread.at(-1)).toMatchObject({
      by: 'agent',
      text: 'Made it 20% larger.',
      does: 'done',
    });
    expect(await comments.openText()).toBe('There are no open comments.\n');

    const again = await comments.say(id, 'Still too small.', 'person');
    expect(again.status).toBe('open');
    expect(again.thread.at(-1)).toMatchObject({
      by: 'person',
      text: 'Still too small.',
      does: 'reopened',
    });
    const text = readFileSync(kept('1.md'), 'utf8');
    expect(text).toContain('- Status: open, opened again after it was marked done');
    expect(text).toContain('the agent, marking it done:\n  > Made it 20% larger.');
    expect(text).toContain('the person, opening it again:\n  > Still too small.');
    expect(text.indexOf('## The thread')).toBeLessThan(text.indexOf('## What was marked'));
  });

  it('says in the thread who marked a comment done or opened it, also without a word', async () => {
    const { id } = await comments.create(draft);
    expect((await comments.setStatus(id, 'open')).thread).toEqual([]);
    const done = await comments.setStatus(id, 'done', 'person', new Date('2026-12-22T12:00:00Z'));
    expect(done.thread).toEqual([
      { by: 'person', at: '2026-12-22T12:00:00.000Z', text: '', does: 'done' },
    ]);
    expect(readFileSync(kept('1.md'), 'utf8')).toContain(
      '2026-12-22 12:00, the person marked it done.',
    );
    // Marks changed on a comment that is done: something is still wanted.
    const changed = await comments.update(id, draft);
    expect(changed.status).toBe('open');
    expect(changed.thread.at(-1)).toMatchObject({ by: 'person', does: 'reopened' });
    expect((await comments.setStatus(id, 'done', 'agent')).thread.at(-1)).toMatchObject({
      by: 'agent',
      does: 'done',
    });
  });

  it('refuses an empty word, and reads a comment kept before there were threads', async () => {
    const made = await comments.create(draft);
    await expect(comments.say(made.id, '  ', 'person')).rejects.toThrow(/Say something/);
    writeFileSync(kept('1.json'), JSON.stringify({ ...made, thread: undefined }));
    expect((await comments.read(1)).thread).toEqual([]);
  });

  it('puts a removed comment in the trash, and never gives its number again', async () => {
    await comments.create(draft);
    const second = await comments.create(draft);
    await comments.remove(second.id);
    expect(existsSync(kept('2.json'))).toBe(false);
    expect(existsSync(path.join(root, '.editor/trash/comments/2.json'))).toBe(true);
    expect((await comments.create(draft)).id).toBe(3);
    expect((await comments.list()).map((comment) => comment.id)).toEqual([1, 3]);
  });

  it('refuses what is not a comment, and a number it does not have', async () => {
    await expect(comments.create({ frame: draft.frame, marks: [] })).rejects.toThrow(Refused);
    await expect(comments.create({ ...draft, extra: 1 })).rejects.toThrow(/not a comment/);
    await expect(comments.read(9)).rejects.toMatchObject({ status: 404 });
    await expect(comments.update(9, draft)).rejects.toMatchObject({ status: 404 });
    expect(existsSync(path.join(root, '.editor/comments'))).toBe(false);
  });

  it('lists the others when one file cannot be read', async () => {
    await comments.create(draft);
    await comments.create(draft);
    writeFileSync(kept('1.json'), '{ "id": 1 }');
    expect((await comments.list()).map((comment) => comment.id)).toEqual([2]);
  });

  it('finds class names in the source: markup, styles with a rule of their own first, scripts', async () => {
    const found = await comments.find(['artwork', 'nowhere', 'on']);
    expect(found.artwork).toEqual({
      markup: ['src/components/Artwork.astro:2'],
      styles: ['src/styles/media.css:3', 'src/styles/media.css:1'],
      // Tests are not where a class is at work, and a word without quotes is not a class.
      scripts: ['src/scripts/cards.ts:1'],
    });
    expect(found.nowhere).toBeUndefined();
    expect(found.on).toBeUndefined();
  });
});
