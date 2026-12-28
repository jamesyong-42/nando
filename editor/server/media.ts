/**
 * Files dropped into a page are filed where the site keeps its media
 * (`public/media/projects/<slug>/…`, see the README's "Media library").
 */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { copyFile, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileName, mediaPath, nextName, folderOk, type MediaKind } from '../lib/names.ts';
import { Refused } from './store.ts';

/** The largest file the editor takes, in bytes: a film of some minutes, with room. */
export const LARGEST = 2 * 1024 * 1024 * 1024;

async function digestOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Uint8Array);
  return hash.digest('hex');
}

/**
 * Saves a file among a project's media and returns its public path. A file that is
 * already there, byte for byte, is used again; another of the same name gets a number.
 * The bytes are written as they come, so a film never has to fit in memory.
 */
export async function fileMedia(
  root: string,
  slug: string,
  kind: MediaKind,
  original: string,
  bytes: Uint8Array | AsyncIterable<Uint8Array>,
): Promise<string> {
  if (!folderOk(slug)) throw new Refused(`“${slug}” is not a page.`, 400);
  let name = fileName(original, kind);
  if (!name) throw new Refused(`The site cannot show this kind of file: ${original}`, 415);

  const waiting = path.join(root, '.editor/tmp', randomUUID());
  await mkdir(path.dirname(waiting), { recursive: true });
  const hash = createHash('sha256');
  let size = 0;
  try {
    const out = createWriteStream(waiting);
    const chunks = bytes instanceof Uint8Array ? [bytes] : bytes;
    for await (const chunk of chunks) {
      size += chunk.byteLength;
      if (size > LARGEST) throw new Refused('The file is over 2 GB.', 413);
      hash.update(chunk);
      if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve));
    }
    await new Promise<void>((resolve, reject) => {
      out.once('error', reject);
      out.end(resolve);
    });
    if (size === 0) throw new Refused('The file is empty.', 400);
    const mine = hash.digest('hex');
    for (let attempt = 0; attempt < 200; attempt++) {
      const media = mediaPath(slug, kind, name);
      const file = path.join(root, 'public', media);
      if (!existsSync(file)) {
        await mkdir(path.dirname(file), { recursive: true });
        await rename(waiting, file);
        return media;
      }
      if ((await digestOf(file)) === mine) return media;
      name = nextName(name);
    }
    throw new Refused('Too many files of that name.', 409);
  } finally {
    await rm(waiting, { force: true });
  }
}

/**
 * Files one of a project's videos again as another kind (a clip as a film, a film as a
 * clip): a copy in the other kind's folder. The first stays until no page shows it.
 */
export async function refile(
  root: string,
  slug: string,
  from: string,
  kind: MediaKind,
): Promise<string> {
  if (!folderOk(slug)) throw new Refused(`“${slug}” is not a page.`, 400);
  const base = path.join(root, 'public/media/projects', slug);
  const file = path.join(root, 'public', from);
  if (!file.startsWith(base + path.sep) || !existsSync(file)) {
    throw new Refused('That file is not among this page’s media.', 400);
  }
  let name = fileName(path.basename(file), kind);
  if (!name) throw new Refused('The site cannot show this kind of file there.', 415);
  const mine = await digestOf(file);
  for (let attempt = 0; attempt < 200; attempt++) {
    const media = mediaPath(slug, kind, name);
    const target = path.join(root, 'public', media);
    if (!existsSync(target)) {
      await mkdir(path.dirname(target), { recursive: true });
      await copyFile(file, target);
      return media;
    }
    if ((await digestOf(target)) === mine) return media;
    name = nextName(name);
  }
  throw new Refused('Too many files of that name.', 409);
}
