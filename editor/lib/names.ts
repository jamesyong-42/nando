/**
 * Names the editor gives to things on disk: a project's slug (its file name and its
 * address) and the files of media dropped into a page.
 */

import { SIDE_WORKS } from '../../src/lib/works.ts';

/** Addresses the site already uses, which no project may take. */
const RESERVED = new Set([
  'home',
  'intro',
  'contact',
  SIDE_WORKS,
  'index',
  'media',
  'fonts',
  '404',
]);

/** Lower case, digits, `-` and `_`: what the host's rule for page addresses lets through. */
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Whether `slug` can be a project's address. The numbered addresses are Readymag's. */
export function slugOk(slug: string): boolean {
  return SLUG.test(slug) && !RESERVED.has(slug) && !/^\d+$/.test(slug);
}

/** Whether media can be filed under a name: a project's slug, or the side works' own. */
export const folderOk = (name: string) => slugOk(name) || name === SIDE_WORKS;

/** A slug made from a title: "Find Your Wonderful" → "find-your-wonderful". */
export function slugFrom(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export type MediaKind = 'image' | 'poster' | 'clip' | 'film' | 'preview';

const FOLDER: Record<MediaKind, string> = {
  image: 'images',
  poster: 'posters',
  clip: 'videos/clips',
  film: 'videos/films',
  preview: 'videos/previews',
};

const EXTENSIONS: Record<MediaKind, readonly string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif', 'svg'],
  poster: ['jpg', 'jpeg', 'png', 'webp', 'avif'],
  clip: ['mp4', 'webm'],
  film: ['mp4', 'webm'],
  preview: ['mp4', 'webm'],
};

/** What a dropped file becomes on a page, by its extension. */
export function kindOf(name: string): 'image' | 'clip' | undefined {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  if (EXTENSIONS.image.includes(extension)) return 'image';
  if (EXTENSIONS.clip.includes(extension)) return 'clip';
  return undefined;
}

/**
 * The file name a dropped file is kept under: its own, in lower case and without
 * anything a URL or a shell would have to escape. Undefined for a kind of file the
 * site does not show.
 */
export function fileName(original: string, kind: MediaKind): string | undefined {
  const match = /^(.*)\.([a-z0-9]+)$/i.exec(original.split(/[\\/]/).pop() ?? '');
  const extension = match?.[2]?.toLowerCase() ?? '';
  if (!EXTENSIONS[kind].includes(extension)) return undefined;
  const stem = slugFrom(match?.[1] ?? '') || kind;
  return `${stem}.${extension === 'jpeg' ? 'jpg' : extension}`;
}

/** The public path of a project's media file: `/media/projects/<slug>/<folder>/<name>`. */
export function mediaPath(slug: string, kind: MediaKind, name: string): string {
  return `/media/projects/${slug}/${FOLDER[kind]}/${name}`;
}

/** `name.ext` → `name-2.ext`, `name-2.ext` → `name-3.ext`: the next name to try. */
export function nextName(name: string): string {
  const match = /^(.*?)(?:-(\d+))?(\.[a-z0-9]+)$/.exec(name);
  if (!match) return `${name}-2`;
  return `${match[1] ?? ''}-${Number(match[2] ?? 1) + 1}${match[3] ?? ''}`;
}

/** The smaller rendition's path beside a picture: `a.png` → `a-720w.webp`. */
export function smallPath(path: string, width: number): string {
  return path.replace(/\.[a-z0-9]+$/i, `-${width}w.webp`);
}
