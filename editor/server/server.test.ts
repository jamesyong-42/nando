import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addPanel, newImage, newProject } from '../lib/document.ts';
import { allowed } from './api.ts';
import { createDoor, LOGIN } from './door.ts';
import { fileMedia, refile } from './media.ts';
import {
  checkSettings,
  CONTENT,
  message,
  publish,
  PUBLISHED,
  readNameStatus,
  readPorcelain,
  readRun,
  runner,
  status,
  wayOf,
} from './publish.ts';
import type { Ran } from './publish.ts';
import { Refused, Store } from './store.ts';

let root: string;
let store: Store;

const write = (file: string, value: unknown) => {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
};
const read = (file: string) => JSON.parse(readFileSync(path.join(root, file), 'utf8')) as unknown;
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

const PICTURE = '/media/projects/one/images/a.webp';

/** A site of two pages, with the files its content refers to. */
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'editor-'));
  store = new Store(root);
  write(
    'src/content/projects/one.json',
    addPanel(newProject('One', 1), newImage(PICTURE, [0, 0, 100, 50])).doc,
  );
  write('src/content/projects/two.json', newProject('Two', 2));
  write('src/data/home.json', {
    statement: 'Work',
    statementFrame: [0, 0, 10, 10],
    statementPhoneFrame: [0, 0, 10, 10],
    height: 100,
    archiveTop: 50,
    rules: [],
    featured: [
      {
        project: 'one',
        title: 'One',
        src: '/media/site/one.mp4',
        poster: '/media/site/one.webp',
        frame: [0, 0, 10, 10],
        phoneFrame: [0, 0, 10, 10],
        radius: 0,
      },
    ],
    archive: [{ project: 'two', title: 'Two', poster: '/media/site/one.webp' }],
  });
  write('src/data/identity.json', {
    wordmark: '/media/site/one.webp',
    signature: '/media/site/one.webp',
    work: { label: 'More Work' },
    intro: { cover: '/media/site/one.webp', statement: 'Hello' },
  });
  write('src/data/contact.json', {
    bio: ['Bio'],
    linkedin: 'https://example.com/',
    wechat: '/media/site/one.webp',
    instagram: 'https://example.com/',
    chevron: '/media/site/one.webp',
  });
  write('src/data/works.json', { title: 'Side works', works: [] });
  write('src/data/images.json', { [PICTURE]: { width: 200, height: 100 } });
  for (const file of [
    'public/media/site/one.mp4',
    'public/media/site/one.webp',
    `public${PICTURE}`,
  ]) {
    write(file, 'bytes');
  }
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the store', () => {
  it('lists the pages in their order', async () => {
    expect(await store.list()).toEqual([
      { slug: 'one', title: 'One', order: 1 },
      { slug: 'two', title: 'Two', order: 2 },
    ]);
  });

  it('saves a page the schema accepts, as Prettier would write it, and says if it changed', async () => {
    const doc = { ...newProject('Two', 2), rules: [1093.0, 1214] };
    expect(await store.write('two', doc)).toBe(true);
    expect(await store.write('two', doc)).toBe(false);
    const text = readFileSync(path.join(root, 'src/content/projects/two.json'), 'utf8');
    expect(text).toContain('"rules": [1093, 1214]');
    expect(text.endsWith('}\n')).toBe(true);
  });

  it('refuses a page the site could not build, and leaves the file alone', async () => {
    const before = read('src/content/projects/two.json');
    await expect(store.write('two', { ...newProject('Two', 2), surprise: true })).rejects.toThrow(
      Refused,
    );
    await expect(store.write('two', { title: 'Two' })).rejects.toThrow(/height/);
    await expect(store.write('../two', newProject('x', 1))).rejects.toThrow(Refused);
    await expect(store.write('three', newProject('x', 3))).rejects.toThrow(/no page/);
    expect(read('src/content/projects/two.json')).toEqual(before);
  });

  it('makes a new page after the last, and not over another', async () => {
    await store.create('three', 'Three');
    expect(read('src/content/projects/three.json')).toMatchObject({
      title: 'Three',
      order: 3,
      panels: [],
    });
    await expect(store.create('three', 'Again')).rejects.toThrow(/already/);
    await expect(store.create('home', 'Home')).rejects.toThrow(Refused);
  });

  it('reorders the pages, given all of them', async () => {
    await store.reorder(['two', 'one']);
    expect((await store.list()).map((entry) => entry.slug)).toEqual(['two', 'one']);
    await expect(store.reorder(['two'])).rejects.toThrow(Refused);
  });

  it('takes a page off the site: to the trash, out of the gallery, the order closed up', async () => {
    await store.create('three', 'Three');
    await store.remove('two');
    expect(await store.list()).toEqual([
      { slug: 'one', title: 'One', order: 1 },
      { slug: 'three', title: 'Three', order: 2 },
    ]);
    expect(read('src/data/home.json')).toMatchObject({ archive: [] });
    expect(await store.problems()).toEqual([]);
    const kept = execFileSync('find', [path.join(root, '.editor/trash'), '-name', 'two.json'], {
      encoding: 'utf8',
    });
    expect(kept.trim()).not.toBe('');
  });

  it('keeps the page the gallery cannot do without', async () => {
    await expect(store.remove('one')).rejects.toThrow(/only one featured/);
    expect(existsSync(path.join(root, 'src/content/projects/one.json'))).toBe(true);
  });

  it('knows the pages that are switched off, and forgets one that is removed', async () => {
    const home = (await store.readData('home')) as { archive: unknown[] };
    await store.writeData('home', {
      ...home,
      archive: [],
      off: ['two'],
      aside: { featured: [], archive: home.archive },
    });
    expect((await store.list()).map((entry) => entry.off)).toEqual([undefined, true]);
    expect(await store.problems()).toEqual([]);
    // Nothing on the site may lead to it: neither the gallery nor the menu.
    await expect(store.writeData('home', { ...home, off: ['two'] })).rejects.toThrow(
      /switched off/,
    );
    const identity = (await store.readData('identity')) as object;
    await store.writeData('identity', { ...identity, work: { label: 'Play', page: 'two' } });
    expect(await store.problems()).toEqual([expect.stringContaining('menu')]);
    await store.remove('two');
    expect(read('src/data/home.json')).toMatchObject({ off: [], aside: { archive: [] } });
    expect(read('src/data/identity.json')).toMatchObject({ work: { label: 'Play' } });
    expect(await store.problems()).toEqual([]);
  });

  it('says what would leave a hole in the site', async () => {
    expect(await store.problems()).toEqual([]);
    rmSync(path.join(root, 'public', PICTURE));
    write('src/content/projects/two.json', { ...newProject('Two', 5) });
    const problems = await store.problems();
    expect(problems).toContainEqual(expect.stringContaining(`missing: ${PICTURE}`));
    expect(problems).toContainEqual(expect.stringContaining('not numbered'));
  });

  it('lets a film wait for its file', async () => {
    const film = {
      type: 'film',
      vimeo: '1',
      label: 'Film',
      src: '/media/projects/two/videos/films/later.mp4',
      frame: [0, 0, 16, 9],
      layer: 1,
    };
    await store.write('two', { ...newProject('Two', 2), panels: [film] });
    expect(await store.problems()).toEqual([]);
  });

  it('sweeps away media no page shows, and only that', async () => {
    write('public/media/projects/one/images/old.webp', 'bytes');
    write('public/media/projects/gone/images/b.webp', 'bytes');
    await store.recordImages({ '/media/projects/gone/images/b.webp': { width: 1, height: 1 } });
    expect(await store.sweep(false)).toHaveLength(3);
    expect(existsSync(path.join(root, 'public/media/projects/one/images/old.webp'))).toBe(true);
    await store.sweep(true);
    expect(existsSync(path.join(root, 'public/media/projects/one/images/old.webp'))).toBe(false);
    expect(existsSync(path.join(root, 'public/media/projects/gone'))).toBe(false);
    expect(existsSync(path.join(root, 'public', PICTURE))).toBe(true);
    expect(existsSync(path.join(root, 'public/media/site/one.mp4'))).toBe(true);
    expect(read('src/data/images.json')).toEqual({ [PICTURE]: { width: 200, height: 100 } });
    expect(await store.sweep(false)).toEqual([]);
  });
});

describe('the gallery, the opening and the contact page', () => {
  it('are read and saved as the site’s schema has them', async () => {
    const identity = (await store.readData('identity')) as { intro: { statement: string } };
    expect(identity.intro.statement).toBe('Hello');
    const next = { ...identity, intro: { ...identity.intro, statement: 'Good day' } };
    expect(await store.writeData('identity', next)).toBe(true);
    expect(read('src/data/identity.json')).toEqual(next);
    await expect(store.writeData('identity', { wordmark: 'not a path' })).rejects.toThrow(Refused);
    await expect(store.writeData('images', {})).rejects.toThrow(/no “images”/);
    // The effects' strengths: only those the site knows, inside what each allows.
    expect(await store.writeData('effects', { tilt: 1.5 })).toBe(true);
    expect(await store.readData('effects')).toEqual({ tilt: 1.5 });
    await expect(store.writeData('effects', { tilt: 40 })).rejects.toThrow(Refused);
    await expect(store.writeData('effects', { wobble: 1 })).rejects.toThrow(Refused);
    // The background: only one the text can be read on, and refused in words.
    expect(await store.writeData('colours', { paper: '#ffffff' })).toBe(true);
    expect(read('src/data/colours.json')).toEqual({ paper: '#ffffff' });
    await expect(store.writeData('colours', { paper: '#222222' })).rejects.toThrow(/too dark/);
    await expect(store.readData('../content/projects/one')).rejects.toThrow(Refused);
  });

  it('keeps the side works, their media in a folder of their own', async () => {
    const src = await fileMedia(root, 'side-works', 'image', 'A.png', new Uint8Array([1]));
    expect(src).toBe('/media/projects/side-works/images/a.png');
    const works = { title: 'Side works', works: [{ src, title: 'A', text: 'About it' }] };
    expect(await store.writeData('works', works)).toBe(true);
    expect((await store.references()).get(src)).toEqual(['works.json']);
    expect(await store.sweep(false)).not.toContain(src);
    await expect(store.writeData('works', { ...works, works: [{ src }] })).rejects.toThrow(Refused);
    // The menu's link may lead to them, there being any or not.
    const identity = (await store.readData('identity')) as { work: object };
    const work = { ...identity.work, page: 'side-works' };
    await store.writeData('identity', { ...identity, work });
    expect(await store.problems()).toEqual([]);
  });

  it('keeps the gallery from linking to a page that is not there', async () => {
    const home = (await store.readData('home')) as { archive: { project: string }[] };
    const lost = { ...home, archive: home.archive.map((row) => ({ ...row, project: 'nowhere' })) };
    await expect(store.writeData('home', lost)).rejects.toThrow(/nowhere/);
  });
});

describe('filing media', () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it('files a picture under a plain name, in its page’s folder', async () => {
    const media = await fileMedia(root, 'two', 'image', 'My Photo (1).PNG', bytes('a'));
    expect(media).toBe('/media/projects/two/images/my-photo-1.png');
    expect(readFileSync(path.join(root, 'public', media), 'utf8')).toBe('a');
  });

  it('uses the same file again, and numbers another of the same name', async () => {
    const first = await fileMedia(root, 'two', 'clip', 'clip.mp4', bytes('a'));
    expect(await fileMedia(root, 'two', 'clip', 'clip.mp4', bytes('a'))).toBe(first);
    expect(await fileMedia(root, 'two', 'clip', 'clip.mp4', bytes('b'))).toBe(
      '/media/projects/two/videos/clips/clip-2.mp4',
    );
  });

  it('refuses what the site cannot show, and names that climb out of the folder', async () => {
    await expect(fileMedia(root, 'two', 'image', 'run.sh', bytes('a'))).rejects.toThrow(Refused);
    await expect(fileMedia(root, '../two', 'image', 'a.png', bytes('a'))).rejects.toThrow(Refused);
    await expect(fileMedia(root, 'two', 'image', 'a.png', bytes(''))).rejects.toThrow(/empty/);
    expect(await fileMedia(root, 'two', 'image', '../../../a.png', bytes('a'))).toBe(
      '/media/projects/two/images/a.png',
    );
  });
});

describe('films', () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const film = (more: object) => ({
    ...newProject('Two', 2),
    panels: [{ type: 'film', label: 'Film', frame: [0, 0, 16, 9], layer: 1, ...more }],
  });

  it('files a film as it comes, piece by piece, apart from the clips', async () => {
    async function* pieces() {
      yield bytes('one ');
      await Promise.resolve();
      yield bytes('two');
    }
    const media = await fileMedia(root, 'two', 'film', 'The Film.mp4', pieces());
    expect(media).toBe('/media/projects/two/videos/films/the-film.mp4');
    expect(readFileSync(path.join(root, 'public', media), 'utf8')).toBe('one two');
    expect(existsSync(path.join(root, '.editor/tmp'))).toBe(true);
    expect(execFileSync('ls', [path.join(root, '.editor/tmp')], { encoding: 'utf8' })).toBe('');
  });

  it('files a clip again as a film, and leaves the clip', async () => {
    const clip = await fileMedia(root, 'two', 'clip', 'loop.mp4', bytes('video'));
    const again = await refile(root, 'two', clip, 'film');
    expect(again).toBe('/media/projects/two/videos/films/loop.mp4');
    expect(await refile(root, 'two', clip, 'film')).toBe(again);
    expect(existsSync(path.join(root, 'public', clip))).toBe(true);
    await expect(refile(root, 'two', '/media/site/one.mp4', 'film')).rejects.toThrow(Refused);
    await expect(
      refile(root, 'two', '/media/projects/two/../../site/one.mp4', 'film'),
    ).rejects.toThrow(Refused);
  });

  it('needs a film without a Vimeo number to have its file', async () => {
    const src = '/media/projects/two/videos/films/own.mp4';
    await expect(store.write('two', film({}))).rejects.toThrow(/video file/);
    await store.write('two', film({ src }));
    expect(await store.problems()).toContainEqual(expect.stringContaining(`missing: ${src}`));
    await fileMedia(root, 'two', 'film', 'own.mp4', bytes('video'));
    expect(await store.problems()).toEqual([]);
  });
});

describe('who may ask', () => {
  const request = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;

  it('only this computer’s own editor', () => {
    const mine = { host: 'localhost:4400', 'x-edit-token': 'secret' };
    expect(allowed(request(mine), 'secret')).toBe(true);
    expect(allowed(request({ ...mine, origin: 'http://localhost:4400' }), 'secret')).toBe(true);
    expect(allowed(request({ ...mine, origin: 'https://example.com' }), 'secret')).toBe(false);
    expect(allowed(request({ ...mine, host: 'example.com' }), 'secret')).toBe(false);
    expect(allowed(request({ host: 'localhost:4400' }), 'secret')).toBe(false);
    expect(allowed(request({ ...mine, 'x-edit-token': 'guess' }), 'secret')).toBe(false);
  });

  it('or the editor at the address it has from outside, over https', () => {
    const outside = 'editor.example.ts.net:8443';
    const theirs = { host: outside, 'x-edit-token': 'secret' };
    expect(allowed(request(theirs), 'secret', outside)).toBe(true);
    expect(allowed(request({ ...theirs, origin: `https://${outside}` }), 'secret', outside)).toBe(
      true,
    );
    // Not without the door being there, not over plain http, not from another address.
    expect(allowed(request(theirs), 'secret')).toBe(false);
    expect(allowed(request({ ...theirs, origin: `http://${outside}` }), 'secret', outside)).toBe(
      false,
    );
    expect(allowed(request({ ...theirs, host: 'editor.example.ts.net' }), 'secret', outside)).toBe(
      false,
    );
    expect(allowed(request({ ...theirs, 'x-edit-token': 'guess' }), 'secret', outside)).toBe(false);
    // This computer's own editor goes on as before.
    expect(
      allowed(request({ host: 'localhost:4400', 'x-edit-token': 'secret' }), 'secret', outside),
    ).toBe(true);
  });
});

describe('the door of an editor reached from outside', () => {
  const password = 'correct horse battery';
  const request = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;
  /** A response that keeps what it was sent. */
  function answer() {
    const kept = { code: 0, headers: {} as Record<string, string>, body: '' };
    const response = {
      headersSent: false,
      writeHead(code: number, headers: Record<string, string> = {}) {
        kept.code = code;
        kept.headers = headers;
      },
      end(body = '') {
        kept.body = body;
      },
    } as unknown as ServerResponse;
    return { kept, response };
  }
  /** A request with a body, as a form sends it. */
  function posted(body: string, headers: Record<string, string> = {}) {
    const stream = Readable.from([Buffer.from(body)]) as unknown as IncomingMessage;
    Object.assign(stream, { method: 'POST', url: LOGIN, headers });
    return stream;
  }
  const asks = (url: string, headers: Record<string, string> = {}) =>
    Object.assign(request(headers), { method: 'GET', url });
  /** Waits for the door to have answered. */
  const answered = async (kept: { code: number }) => {
    for (let i = 0; i < 100 && kept.code === 0; i++)
      await new Promise((done) => setTimeout(done, 5));
  };

  it('refuses a password that is too short to stand on the internet', () => {
    expect(() => createDoor({ host: 'a', password: 'short' })).toThrow(/at least 12/);
  });

  it('shows a page the form, and refuses everything else, until the password is given', () => {
    const door = createDoor({ host: 'a', password }, 0);
    const page = answer();
    expect(door.answers(asks('/__edit/', { accept: 'text/html' }), page.response)).toBe(true);
    expect(page.kept.code).toBe(401);
    expect(page.kept.body).toContain('name="password"');
    for (const url of ['/__edit/api/pages', '/src/data/home.json', '/@vite/client', '/@fs/etc/x']) {
      const other = answer();
      expect(door.answers(asks(url), other.response)).toBe(true);
      expect(other.kept.code).toBe(401);
      expect(other.kept.body).not.toContain('<form');
    }
  });

  it('lets the right password in, with a cookie for this run only', async () => {
    const door = createDoor({ host: 'a', password }, 0);
    const wrong = answer();
    door.answers(posted('password=correct+horse'), wrong.response);
    await answered(wrong.kept);
    expect(wrong.kept.code).toBe(401);
    expect(wrong.kept.headers['set-cookie']).toBeUndefined();
    expect(wrong.kept.body).toContain('not the password');

    const right = answer();
    door.answers(
      posted('password=correct+horse+battery', { 'x-forwarded-proto': 'https' }),
      right.response,
    );
    await answered(right.kept);
    expect(right.kept.code).toBe(303);
    expect(right.kept.headers.location).toBe('/__edit/');
    const cookie = right.kept.headers['set-cookie'] ?? '';
    expect(cookie).toMatch(/^edit-session=[^;]+; Path=\/; HttpOnly; Secure; SameSite=Strict$/);

    const session = cookie.split(';')[0] ?? '';
    const through = answer();
    expect(door.open(asks('/', { cookie: session }))).toBe(true);
    expect(
      door.answers(asks('/__edit/api/pages', { cookie: `other=1; ${session}` }), through.response),
    ).toBe(false);
    expect(through.kept.code).toBe(0);
    // A guessed cookie, or one from another run of the editor, opens nothing.
    expect(door.open(asks('/', { cookie: 'edit-session=guess' }))).toBe(false);
    expect(createDoor({ host: 'a', password }, 0).open(asks('/', { cookie: session }))).toBe(false);
  });
});

describe('reading git', () => {
  it('reads the working tree’s changes', () => {
    expect(
      readPorcelain(' M src/a.json\0?? public/media/b.webp\0D  old.json\0R  new.json\0was.json\0'),
    ).toEqual([
      { path: 'src/a.json', state: 'changed' },
      { path: 'public/media/b.webp', state: 'added' },
      { path: 'old.json', state: 'removed' },
      { path: 'new.json', state: 'changed' },
    ]);
  });

  it('reads the changes between two commits', () => {
    expect(readNameStatus('M\0a.json\0A\0b.json\0D\0c.json\0R100\0old.json\0new.json\0')).toEqual([
      { path: 'a.json', state: 'changed' },
      { path: 'b.json', state: 'added' },
      { path: 'c.json', state: 'removed' },
      { path: 'new.json', state: 'added' },
    ]);
  });

  it('keeps only settings that are what they say', () => {
    const target = { bucket: 's3://my-bucket/site', distribution: 'E1ABCDEFGHIJKL' };
    expect(checkSettings({ target, push: true })).toEqual({ target, push: true });
    expect(
      checkSettings({ target: { bucket: 's3://x; rm -rf /', distribution: 'E1ABCDEFGHIJKL' } }),
    ).toEqual({});
    expect(checkSettings({ target: { bucket: 'my-bucket', distribution: 'e1' } })).toEqual({});
    expect(checkSettings('nonsense')).toEqual({});
    expect(checkSettings({ push: false })).toEqual({ push: false });
  });

  it('lets the repository put the site online only where there is one and it was chosen', () => {
    const target = { bucket: 's3://my-bucket', distribution: 'E1ABCDEFGHIJKL' };
    expect(wayOf({ push: true, target }, true, true)).toBe('repository');
    expect(wayOf({ push: true, target }, false, true)).toBe('here');
    expect(wayOf({ target }, true, true)).toBe('here');
    expect(wayOf({ target }, true, false)).toBe('none');
    expect(wayOf({ deploy: ['make', 'live'] }, false, false)).toBe('command');
    expect(wayOf({}, true, true)).toBe('none');
  });

  it('spares a publish the full checks: they pass over exactly what a publish commits', () => {
    const checks = readFileSync(
      path.resolve(import.meta.dirname, '../../.github/workflows/ci.yml'),
      'utf8',
    );
    const list = /\n {4}paths-ignore:\n((?: {6}- .+\n)+)/.exec(checks)?.[1] ?? '';
    const passed = list
      .split('\n')
      .filter(Boolean)
      .map((line) => line.replace(/^ {6}- /, '').replace(/\/\*\*$/, ''));
    expect(passed.toSorted()).toEqual([...CONTENT].toSorted());
  });

  it('reads a run of the repository, and nothing from what is not one', () => {
    const jobs = [
      { steps: [{ name: 'Fetch the media', status: 'completed', conclusion: 'success' }] },
    ];
    const run = { databaseId: 7, status: 'completed', conclusion: 'success', url: 'https://x/7' };
    expect(readRun(JSON.stringify([run]))).toEqual({
      ...run,
      databaseId: undefined,
      id: 7,
      steps: [],
    });
    expect(readRun('a notice\n' + JSON.stringify({ ...run, jobs }))?.steps).toEqual(jobs[0]?.steps);
    expect(readRun('[]')).toBeUndefined();
    expect(readRun('no such workflow')).toBeUndefined();
  });

  it('names the pages in the commit', () => {
    expect(message([{ path: 'src/content/projects/one.json', state: 'changed' }])).toBe(
      'content: publish one',
    );
    expect(message([])).toBe('content: publish the site');
  });
});

describe('publishing', () => {
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  /** A way to put the site online that only notes it was asked. */
  const deployWith = (code: number) =>
    write('.editor/publish.json', {
      deploy: [
        'node',
        '-e',
        `require('fs').writeFileSync('deployed.txt', 'yes'); process.exit(${code})`,
      ],
    });

  beforeEach(() => {
    lines.length = 0;
    write('.gitignore', '.editor/\ndeployed.txt\n');
    write('package.json', {
      name: 'site',
      private: true,
      scripts: { 'media:catalog': 'node -e ""' },
    });
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'user.email', 'editor@example.com');
    git('config', 'user.name', 'Editor');
    git('config', 'commit.gpgsign', 'false');
    git('add', '-A');
    git('commit', '--quiet', '-m', 'first');
  });

  it('finds nothing to publish in a clean tree', async () => {
    expect(await status(root)).toMatchObject({
      branch: 'main',
      changes: [],
      other: [],
      remote: false,
    });
  });

  it('deploys, then keeps the content as a commit and marks it as live', async () => {
    deployWith(0);
    await store.write('two', { ...newProject('Two, edited', 2) });
    await fileMedia(root, 'two', 'image', 'unused.png', new TextEncoder().encode('x'));
    expect((await status(root)).changes.map((change) => change.path)).toEqual([
      'public/media/projects/two/images/unused.png',
      'src/content/projects/two.json',
    ]);

    const outcome = await publish(root, store, {}, log);
    expect(outcome, lines.join('\n')).toEqual({ ok: true, live: true });
    expect(existsSync(path.join(root, 'deployed.txt'))).toBe(true);
    expect(git('log', '-1', '--format=%s').trim()).toBe('content: publish two');
    expect(git('show', '--name-only', '--format=', 'HEAD').trim()).toBe(
      'src/content/projects/two.json',
    );
    expect(git('rev-parse', PUBLISHED).trim()).toBe(git('rev-parse', 'HEAD').trim());
    // The picture no page shows went to the trash, not into the commit.
    expect(existsSync(path.join(root, 'public/media/projects/two/images/unused.png'))).toBe(false);
    const after = await status(root);
    expect(after.changes).toEqual([]);
    expect(after.published).toBeDefined();
  });

  it('commits nothing but content, and refuses when other files have changed', async () => {
    deployWith(0);
    await store.write('two', { ...newProject('Two, edited', 2) });
    write('src/code.ts', 'export {};\n');
    expect(await publish(root, store, {}, log)).toEqual({ ok: false, live: false });
    expect(existsSync(path.join(root, 'deployed.txt'))).toBe(false);
    expect(lines.join('\n')).toContain('src/code.ts');

    expect(await publish(root, store, { allowOther: true }, log)).toEqual({ ok: true, live: true });
    expect(git('show', '--name-only', '--format=', 'HEAD').trim()).toBe(
      'src/content/projects/two.json',
    );
    expect(git('status', '--porcelain').trim()).toBe('?? src/code.ts');
  });

  it('keeps nothing when the site could not be put online', async () => {
    deployWith(1);
    await store.write('two', { ...newProject('Two, edited', 2) });
    expect(await publish(root, store, {}, log)).toEqual({ ok: false, live: false });
    expect(git('log', '-1', '--format=%s').trim()).toBe('first');
    expect((await status(root)).changes).toHaveLength(1);
  });

  it('publishes nothing while the content has a hole in it', async () => {
    deployWith(0);
    rmSync(path.join(root, 'public', PICTURE));
    expect(await publish(root, store, {}, log)).toEqual({ ok: false, live: false });
    expect(existsSync(path.join(root, 'deployed.txt'))).toBe(false);
  });

  it('tells content changed since the last publish from content that is live', async () => {
    deployWith(0);
    await store.write('two', { ...newProject('Two, edited', 2) });
    await publish(root, store, {}, log);
    await store.write('one', { ...newProject('One, edited', 1) });
    git('add', '-A');
    git('commit', '--quiet', '-m', 'by hand');
    expect((await status(root)).changes).toEqual([
      { path: 'src/content/projects/one.json', state: 'changed' },
    ]);
  });
});

describe('publishing through the repository', () => {
  const lines: string[] = [];
  const log = (line: string) => lines.push(line);
  const QUICK = { every: 1, starts: 300, longest: 3000 };
  let origin: string;
  /** What the stand-in for the GitHub CLI was asked. */
  let asked: string[];

  /** Git as it is, and a GitHub CLI that answers as `answers` says (or is not there). */
  const github = (answers: (args: string) => unknown) => {
    const real = runner(root);
    return (command: string, args: readonly string[], onLine?: (line: string) => void) => {
      if (command !== 'gh') return real(command, args, onLine);
      asked.push(args.join(' '));
      const answer = answers(args.join(' '));
      const ran: Ran =
        answer === undefined
          ? { code: 127, output: '' }
          : { code: 0, output: JSON.stringify(answer) };
      return Promise.resolve(ran);
    };
  };
  const run = (status: string, conclusion = '', steps: [string, string, string][] = []) => ({
    databaseId: 7,
    status,
    conclusion,
    url: 'https://github.example/runs/7',
    jobs: [
      { steps: steps.map(([name, state, end]) => ({ name, status: state, conclusion: end })) },
    ],
  });

  beforeEach(() => {
    lines.length = 0;
    asked = [];
    write('.gitignore', '.editor/\n');
    write('package.json', {
      name: 'site',
      private: true,
      scripts: { 'media:catalog': 'node -e ""', build: 'node -e "process.exit(9)"' },
    });
    write('.editor/publish.json', { push: true });
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'user.email', 'editor@example.com');
    git('config', 'user.name', 'Editor');
    git('config', 'commit.gpgsign', 'false');
    git('add', '-A');
    git('commit', '--quiet', '-m', 'first');
    origin = mkdtempSync(path.join(tmpdir(), 'editor-origin-'));
    execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', origin]);
    git('remote', 'add', 'origin', origin);
    git('push', '--quiet', 'origin', 'main');
  });
  afterEach(() => rmSync(origin, { recursive: true, force: true }));

  const there = () =>
    execFileSync('git', ['rev-parse', 'main'], { cwd: origin, encoding: 'utf8' }).trim();

  it('pushes the version and follows the repository until the site is online', async () => {
    await store.write('two', { ...newProject('Two, edited', 2) });
    write('src/code.ts', 'export {};\n');
    expect(await status(root)).toMatchObject({ way: 'repository', other: ['src/code.ts'] });

    let asks = 0;
    const outcome = await publish(
      root,
      store,
      {},
      log,
      github((args) => {
        if (args.startsWith('run list')) return ++asks < 3 ? [] : [run('queued')];
        if (++asks < 6) {
          return run('in_progress', '', [
            ['Set up job', 'completed', 'success'],
            ['Fetch the media', 'in_progress', ''],
            ['Build, upload and clear the cache', 'pending', ''],
          ]);
        }
        return run('completed', 'success', [
          ['Fetch the media', 'completed', 'success'],
          ['Build, upload and clear the cache', 'completed', 'success'],
        ]);
      }),
      QUICK,
    );
    expect(outcome, lines.join('\n')).toEqual({ ok: true, live: true });
    // The repository has the commit, and builds from it: nothing was built here, and
    // the file that is not content neither held the publish up nor went along.
    expect(there()).toBe(git('rev-parse', 'HEAD').trim());
    expect(git('log', '-1', '--format=%s').trim()).toBe('content: publish two');
    expect(git('status', '--porcelain').trim()).toBe('?? src/code.ts');
    expect(git('rev-parse', PUBLISHED).trim()).toBe(git('rev-parse', 'HEAD').trim());
    expect(asked[0]).toContain(`--workflow deploy.yml --commit ${there()}`);
    const account = lines.join('\n');
    expect(account).toContain('  Fetch the media\n  Build, upload and clear the cache');
    expect(account).not.toContain('Set up job');
    expect(lines.at(-1)).toBe('✓ Published.');
  });

  it('says so when the repository could not put the site online, and asks again next time', async () => {
    git('tag', PUBLISHED);
    const live = git('rev-parse', 'HEAD').trim();
    await store.write('two', { ...newProject('Two, edited', 2) });
    const broken = run('completed', 'failure', [['Check the content', 'completed', 'failure']]);
    const first = await publish(
      root,
      store,
      {},
      log,
      github(() => [broken]),
      QUICK,
    );
    expect(first, lines.join('\n')).toEqual({ ok: false, live: false });
    expect(lines.join('\n')).toContain('“Check the content” failed');
    expect(lines.join('\n')).toContain('https://github.example/runs/7');
    // The version is kept, here and there, but nothing says it is live.
    expect(there()).toBe(git('rev-parse', 'HEAD').trim());
    expect(git('rev-parse', PUBLISHED).trim()).toBe(live);
    expect((await status(root)).changes).toHaveLength(1);

    lines.length = 0;
    asked = [];
    let again = false;
    const second = await publish(
      root,
      store,
      {},
      log,
      github((args) => {
        if (args === 'run rerun 7') again = true;
        if (args.startsWith('run list')) return [again ? run('queued') : broken];
        return again ? run('completed', 'success') : broken;
      }),
      QUICK,
    );
    expect(second, lines.join('\n')).toEqual({ ok: true, live: true });
    expect(asked).toContain('run rerun 7');
    expect(git('log', '-1', '--format=%s').trim()).toBe('content: publish two');
    expect((await status(root)).changes).toEqual([]);
  });

  it('does nothing over again for a version that is online', async () => {
    const outcome = await publish(
      root,
      store,
      {},
      log,
      github(() => [run('completed', 'success')]),
      QUICK,
    );
    expect(outcome, lines.join('\n')).toEqual({ ok: true, live: true });
    expect(asked).toHaveLength(1);
    expect(lines.join('\n')).toContain('already shows this version');
  });

  it('hands the version over where the repository cannot be followed', async () => {
    await store.write('two', { ...newProject('Two, edited', 2) });
    const outcome = await publish(
      root,
      store,
      {},
      log,
      github(() => undefined),
      QUICK,
    );
    expect(outcome, lines.join('\n')).toEqual({ ok: true, live: false, sent: true });
    expect(there()).toBe(git('rev-parse', 'HEAD').trim());
    expect(git('rev-parse', PUBLISHED).trim()).toBe(git('rev-parse', 'HEAD').trim());
  });

  it('keeps the version here when the repository does not take it', async () => {
    // Someone else has pushed in the meantime.
    const other = mkdtempSync(path.join(tmpdir(), 'editor-other-'));
    const elsewhere = (...args: string[]) => execFileSync('git', args, { cwd: other });
    execFileSync('git', ['clone', '--quiet', origin, other]);
    writeFileSync(path.join(other, 'note.txt'), 'x');
    elsewhere('add', '-A');
    elsewhere(
      '-c',
      'user.email=o@example.com',
      '-c',
      'user.name=O',
      'commit',
      '--quiet',
      '-m',
      'theirs',
    );
    elsewhere('push', '--quiet', 'origin', 'main');
    rmSync(other, { recursive: true, force: true });
    const theirs = there();

    await store.write('two', { ...newProject('Two, edited', 2) });
    const outcome = await publish(
      root,
      store,
      {},
      log,
      github(() => undefined),
      QUICK,
    );
    expect(outcome, lines.join('\n')).toEqual({ ok: false, live: false });
    expect(there()).toBe(theirs);
    expect(git('log', '-1', '--format=%s').trim()).toBe('content: publish two');
    expect(asked).toEqual([]);
  });
});
