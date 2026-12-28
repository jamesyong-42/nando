/** The side works (src/data/works.json) for the editor: what its form does to them. */
import type { z } from 'astro/zod';
import { isVideo } from '../../src/lib/works.ts';
import type { works } from '../../src/lib/schema.ts';

export type WorksDoc = z.input<typeof works>;
export type WorkDoc = WorksDoc['works'][number];

/** A name to start from, read out of a file's: `night-market_02.JPG` → “Night market 02”. */
export function nameFrom(file: string): string {
  const words = file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_\s]+/g, ' ')
    .trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Untitled';
}

/** Adds a work after the others. */
export function addWork(doc: WorksDoc, work: WorkDoc): WorksDoc {
  return { ...doc, works: [...doc.works, work] };
}

export function withWork(
  doc: WorksDoc,
  index: number,
  change: (work: WorkDoc) => WorkDoc,
): WorksDoc {
  return { ...doc, works: doc.works.map((work, at) => (at === index ? change(work) : work)) };
}

export function withoutWork(doc: WorksDoc, index: number): WorksDoc {
  return { ...doc, works: doc.works.filter((_, at) => at !== index) };
}

/** Changes a work's place with the one before it or after it. */
export function moveWork(doc: WorksDoc, index: number, by: -1 | 1): WorksDoc {
  const works = [...doc.works];
  const [moved] = works.splice(index, 1);
  if (!moved || index + by < 0 || index + by > works.length) return doc;
  works.splice(index + by, 0, moved);
  return { ...doc, works };
}

/** Another file for a work: what was said of it stays, but for a sound it no longer has. */
export function refiled(work: WorkDoc, file: Pick<WorkDoc, 'src' | 'poster'>): WorkDoc {
  const { title, text, sound } = work;
  return {
    src: file.src,
    ...(file.poster ? { poster: file.poster } : {}),
    title,
    ...(text ? { text } : {}),
    ...(sound && isVideo(file.src) ? { sound } : {}),
  };
}
