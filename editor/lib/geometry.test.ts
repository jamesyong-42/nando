import { describe, expect, it } from 'vitest';
import {
  holds,
  move,
  resize,
  round,
  SMALLEST,
  snapMove,
  snapResize,
  type Box,
} from './geometry.ts';

const page: Box = [0, 0, 1024, 2000];

describe('resize', () => {
  const box: Box = [100, 100, 400, 200];

  it('moves only the sides its handle holds', () => {
    expect(resize(box, 'e', 50, 30)).toEqual([100, 100, 450, 200]);
    expect(resize(box, 'nw', 50, 30)).toEqual([150, 130, 350, 170]);
    expect(resize(box, 's', 50, 30)).toEqual([100, 100, 400, 230]);
  });

  it('keeps a locked box in proportion, about the corner opposite the handle', () => {
    expect(resize(box, 'se', 100, 0, 'locked')).toEqual([100, 100, 500, 250]);
    const [x, y, w, h] = resize(box, 'nw', -100, 0, 'locked');
    expect([x + w, y + h]).toEqual([500, 300]);
    expect(w / h).toBeCloseTo(2);
  });

  it('follows whichever way a locked corner was pulled further', () => {
    expect(resize(box, 'se', 0, 100, 'locked')).toEqual([100, 100, 600, 300]);
  });

  it('changes only the width of running text', () => {
    expect(resize(box, 'se', 60, 500, 'width')).toEqual([100, 100, 460, 200]);
    expect(resize(box, 'w', 60, 0, 'width')).toEqual([160, 100, 340, 200]);
  });

  it('never makes a box smaller than the smallest', () => {
    expect(resize(box, 'e', -1000, 0)[2]).toBe(SMALLEST);
    const [, , w, h] = resize(box, 'se', -1000, -1000, 'locked');
    expect(Math.min(w, h)).toBeGreaterThanOrEqual(SMALLEST);
    expect(w / h).toBeCloseTo(2);
  });
});

describe('snapping', () => {
  const other: Box = [600, 300, 200, 100];

  it('brings a moved box onto a line of another within reach, and says which', () => {
    const { box, guides } = snapMove([396, 500, 200, 100], [other], page, 6);
    expect(box[0]).toBe(400);
    expect(guides).toEqual([{ axis: 'x', at: 600, from: 300, to: 600 }]);
  });

  it('brings it onto the middle and the sides of the page', () => {
    expect(snapMove([413, 700, 200, 100], [], page, 6).box[0]).toBe(412);
    expect(snapMove([3, 700, 200, 100], [], page, 6).box[0]).toBe(0);
    expect(snapMove([821, 700, 200, 100], [], page, 6).box[0]).toBe(824);
  });

  it('leaves a box that is near nothing where it is', () => {
    const moved: Box = [333, 777, 200, 100];
    expect(snapMove(moved, [other], page, 6)).toEqual({ box: moved, guides: [] });
    expect(snapMove([396, 500, 200, 100], [other], page, 0).box[0]).toBe(396);
  });

  it('brings only the dragged side of a sized box onto a line', () => {
    const { box } = snapResize([100, 500, 497, 100], 'e', [other], page, 6);
    expect(box).toEqual([100, 500, 500, 100]);
    expect(snapResize([597, 500, 100, 100], 'w', [other], page, 6).box).toEqual([
      600, 500, 97, 100,
    ]);
  });
});

describe('boxes', () => {
  it('are moved, rounded to a tenth and tested for a point', () => {
    expect(move([1, 2, 3, 4], 10, -2)).toEqual([11, 0, 3, 4]);
    expect(round([1.04, 2.26, 3.333, 4])).toEqual([1, 2.3, 3.3, 4]);
    expect(holds([0, 0, 10, 10], 10, 5)).toBe(true);
    expect(holds([0, 0, 10, 10], 11, 5)).toBe(false);
  });
});
