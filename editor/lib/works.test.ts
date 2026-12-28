import { describe, expect, it } from 'vitest';
import { works } from '../../src/lib/schema.ts';
import {
  addWork,
  moveWork,
  nameFrom,
  refiled,
  withoutWork,
  withWork,
  type WorksDoc,
} from './works.ts';

const doc: WorksDoc = {
  title: 'Side works',
  works: [
    { src: '/media/a.webp', title: 'A' },
    { src: '/media/b.mp4', poster: '/media/b.webp', title: 'B', text: 'About it', sound: true },
  ],
};
const titles = ({ works }: WorksDoc) => works.map(({ title }) => title);

describe('the side works in the editor', () => {
  it('names a work after its file, for a start', () => {
    expect(nameFrom('night-market_02.JPG')).toBe('Night market 02');
    expect(nameFrom('.png')).toBe('Untitled');
  });

  it('adds, changes, orders and removes them, and never the document it was given', () => {
    const more = addWork(doc, { src: '/media/c.webp', title: 'C' });
    expect(titles(more)).toEqual(['A', 'B', 'C']);
    expect(titles(moveWork(more, 2, -1))).toEqual(['A', 'C', 'B']);
    expect(moveWork(more, 0, -1)).toBe(more);
    expect(moveWork(more, 2, 1)).toBe(more);
    expect(titles(withoutWork(more, 1))).toEqual(['A', 'C']);
    expect(titles(withWork(more, 0, (work) => ({ ...work, title: 'Z' })))).toEqual(['Z', 'B', 'C']);
    expect(titles(doc)).toEqual(['A', 'B']);
    expect(works.safeParse(more).success).toBe(true);
  });

  it('keeps what was said of a work that gets another file', () => {
    const [, second] = doc.works;
    if (!second) throw new Error('No work');
    expect(refiled(second, { src: '/media/d.webp' })).toEqual({
      src: '/media/d.webp',
      title: 'B',
      text: 'About it',
    });
    expect(refiled(second, { src: '/media/d.mp4', poster: '/media/d.webp' }).sound).toBe(true);
  });
});
