/**
 * A file dropped into a page is made ready by the browser itself, so the editor needs
 * no image tools installed: it is measured, a very large picture is brought down to
 * what a screen can show, a smaller rendition is made for phones, a clip gets a still
 * of its first frame as its poster, and a picture with see-through parts is marked as a
 * cut-out (see `images` in src/lib/schema.ts).
 */
import { kindOf } from '../lib/names.ts';
import { api, Failed } from './api.ts';

/** Wider pictures are brought down to this: twice the widest the page shows one. */
const WIDEST = 2560;
/** A picture at least this wide gets a smaller rendition… */
const NEEDS_SMALL = 1200;
/** …of this width. */
const SMALL = 720;

export interface Placed {
  kind: 'image' | 'clip' | 'film';
  path: string;
  width: number;
  height: number;
  poster?: string;
  /** A video's length, in seconds. */
  duration?: number;
}

/** A video longer than this, in seconds, is taken for a film, not a clip that loops. */
export const FILM_FROM = 30;

async function encode(source: CanvasImageSource, width: number, height: number, quality: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Failed('This browser cannot prepare pictures.');
  context.drawImage(source, 0, 0, width, height);
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality });
  // A browser that cannot write WebP answers with a PNG: far too large to be of use.
  return blob.type === 'image/webp' ? blob : undefined;
}

/** Whether any of a picture is see-through, judged on a small copy of it. */
function seeThrough(bitmap: ImageBitmap): boolean {
  const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(bitmap, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  for (let index = 3; index < data.length; index += 4) {
    if ((data[index] ?? 255) < 250) return true;
  }
  return false;
}

const stem = (name: string) => name.replace(/\.[a-z0-9]+$/i, '');
const base = (path: string) => path.split('/').pop() ?? path;

async function placeImage(file: File, slug: string): Promise<Placed> {
  if (/\.(svg|gif)$/i.test(file.name)) {
    // Drawings and animations are kept as they are; the browser only measures them.
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const path = await api.upload(slug, 'image', file.name, file);
      const width = image.naturalWidth || 400;
      const height = image.naturalHeight || 400;
      await api.recordImages({ [path]: { width, height } });
      return { kind: 'image', path, width, height };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const bitmap = await createImageBitmap(file).catch(() => undefined);
  if (!bitmap) throw new Failed(`${file.name} could not be read as a picture.`);
  let { width, height } = bitmap;
  let bytes: Blob = file;
  let name = file.name;
  if (width > WIDEST) {
    const scaled = await encode(bitmap, WIDEST, Math.round((height * WIDEST) / width), 0.9);
    if (scaled) {
      height = Math.round((height * WIDEST) / width);
      width = WIDEST;
      bytes = scaled;
      name = `${stem(file.name)}.webp`;
    }
  }
  const path = await api.upload(slug, 'image', name, bytes);
  const info: Record<string, unknown> = { width, height };
  if (/\.(png|webp|avif)$/i.test(name) && seeThrough(bitmap)) info.cutout = true;
  if (width >= NEEDS_SMALL) {
    const small = await encode(bitmap, SMALL, Math.round((height * SMALL) / width), 0.82);
    if (small) {
      info.small = await api.upload(slug, 'image', `${stem(base(path))}-${SMALL}w.webp`, small);
      info.smallWidth = SMALL;
    }
  }
  bitmap.close();
  await api.recordImages({ [path]: info });
  return { kind: 'image', path, width, height };
}

/** A still of a video's first moment, as a WebP. */
async function firstFrame(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Failed(`${file.name} cannot be played.`)), {
        once: true,
      });
    });
    await new Promise<void>((resolve) => {
      video.addEventListener('seeked', () => resolve(), { once: true });
      video.currentTime = Math.min(0.1, (video.duration || 1) / 2);
    });
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height) throw new Failed(`${file.name} has no picture.`);
    const duration = Number.isFinite(video.duration) ? Math.round(video.duration) : undefined;
    return { width, height, duration, blob: await encode(video, width, height, 0.85) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Files a video: as a clip (a silent loop), as a film (with its controls and sound) or
 * as a gallery card's preview. `name` files it under another name than its own: a film
 * whose place was kept for it (MEDIA.md).
 */
export async function placeVideo(
  file: File,
  slug: string,
  kind: 'clip' | 'film' | 'preview',
  name = file.name,
): Promise<Placed> {
  const { width, height, duration, blob } = await firstFrame(file);
  const path = await api.upload(slug, kind, name, file);
  let poster: string | undefined;
  if (blob) {
    poster = await api.upload(slug, 'poster', `${stem(base(path))}.webp`, blob);
    await api.recordImages({ [poster]: { width, height } });
  }
  return {
    kind: kind === 'film' ? 'film' : 'clip',
    path,
    width,
    height,
    ...(poster ? { poster } : {}),
    ...(duration ? { duration } : {}),
  };
}

/** How long a video file runs, in seconds, without reading all of it. */
async function lengthOf(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.src = url;
    await new Promise<void>((resolve) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => resolve(), { once: true });
    });
    return Number.isFinite(video.duration) ? video.duration : 0;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Files a dropped or chosen file among a project's media, ready to be shown. A video
 * becomes a film if it is long, a clip if not, unless `as` says which.
 */
export async function place(file: File, slug: string, as?: 'clip' | 'film'): Promise<Placed> {
  const kind = kindOf(file.name);
  if (kind === 'image') return placeImage(file, slug);
  if (kind === 'clip') {
    return placeVideo(file, slug, as ?? ((await lengthOf(file)) > FILM_FROM ? 'film' : 'clip'));
  }
  throw new Failed(`The site cannot show this kind of file: ${file.name}`);
}

/** A poster for a film or a clip: a picture, filed with the posters. */
export async function placePoster(file: File, slug: string): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => undefined);
  if (!bitmap) throw new Failed(`${file.name} could not be read as a picture.`);
  const scale = Math.min(1, WIDEST / bitmap.width);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const blob = await encode(bitmap, width, height, 0.88);
  bitmap.close();
  const path = blob
    ? await api.upload(slug, 'poster', `${stem(file.name)}.webp`, blob)
    : await api.upload(slug, 'poster', file.name, file);
  await api.recordImages({ [path]: { width, height } });
  return path;
}
