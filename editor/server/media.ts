/**
 * Files dropped into a page are filed where the site keeps its media
 * (`public/media/projects/<slug>/…`, see the README's "Media library").
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileName, mediaPath, nextName, slugOk, type MediaKind } from '../lib/names.ts';
import { Refused } from './store.ts';

/** The largest file the editor takes, in bytes. Longer films belong on Vimeo. */
export const LARGEST = 250 * 1024 * 1024;

const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/**
 * Saves a file among a project's media and returns its public path. A file that is
 * already there, byte for byte, is used again; another of the same name gets a number.
 */
export async function fileMedia(
  root: string,
  slug: string,
  kind: MediaKind,
  original: string,
  bytes: Uint8Array,
): Promise<string> {
  if (!slugOk(slug)) throw new Refused(`“${slug}” is not a page.`, 400);
  if (bytes.byteLength === 0) throw new Refused('The file is empty.', 400);
  if (bytes.byteLength > LARGEST) throw new Refused('The file is over 250 MB.', 413);
  let name = fileName(original, kind);
  if (!name) throw new Refused(`The site cannot show this kind of file: ${original}`, 415);
  const mine = digest(bytes);
  for (let attempt = 0; attempt < 200; attempt++) {
    const media = mediaPath(slug, kind, name);
    const file = path.join(root, 'public', media);
    if (!existsSync(file)) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, bytes);
      return media;
    }
    if (digest(await readFile(file)) === mine) return media;
    name = nextName(name);
  }
  throw new Refused('Too many files of that name.', 409);
}
