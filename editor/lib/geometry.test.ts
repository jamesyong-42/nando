import { describe, expect, it } from 'vitest';
import {
  angleTo,
  holds,
  holdsTurned,
  move,
  resize,
  resizeTurned,
  round,
  SMALLEST,
  snapMove,
  snapResize,
  tidyAngle,
  turn,
  type Box,
  type Handle,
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

describe('turning', () => {
  const box: Box = [100, 100, 400, 200];
  /** Where a point of a box (in shares of it) is on the page, the box turned about its middle. */
  const pointOf = ([x, y, w, h]: Box, shareX: number, shareY: number, degrees: number) => {
    const [offX, offY] = turn((shareX - 0.5) * w, (shareY - 0.5) * h, degrees);
    return [x + w / 2 + offX, y + h / 2 + offY];
  };

  it('goes clockwise, as the page turns things', () => {
    const [x, y] = turn(1, 0, 90);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(1);
    expect(angleTo(0, -50)).toBeCloseTo(0);
    expect(angleTo(50, 0)).toBeCloseTo(90);
    expect(angleTo(0, 50)).toBeCloseTo(180);
    expect(angleTo(-50, 0)).toBeCloseTo(-90);
  });

  it('keeps an angle in whole degrees, over -180 and up to 180', () => {
    expect(tidyAngle(12.4)).toBe(12);
    expect(tidyAngle(190)).toBe(-170);
    expect(tidyAngle(-180)).toBe(180);
    expect(tidyAngle(360)).toBe(0);
    expect(Object.is(tidyAngle(-0.2), 0)).toBe(true);
  });

  it('brings one that is near a quarter turn onto it, unless it is to be free', () => {
    expect(tidyAngle(2.6)).toBe(0);
    expect(tidyAngle(-88)).toBe(-90);
    expect(tidyAngle(177.5)).toBe(180);
    expect(tidyAngle(4)).toBe(4);
    expect(tidyAngle(2.6, undefined, true)).toBe(3);
  });

  it('goes in steps where it is told to', () => {
    expect(tidyAngle(22, 15)).toBe(15);
    expect(tidyAngle(23, 15)).toBe(30);
    expect(tidyAngle(-100, 15)).toBe(-105);
  });

  it('sizes a box that is not turned as ever', () => {
    for (const handle of ['e', 'nw', 's'] as const) {
      expect(resizeTurned(box, handle, 50, 30, 0)).toEqual(resize(box, handle, 50, 30));
    }
  });

  it('sizes a turned box along its own sides, and holds the point opposite the handle', () => {
    const handles: Handle[] = ['e', 'se', 'nw', 'n'];
    for (const degrees of [30, 90, -135]) {
      for (const handle of handles) {
        const heldX = handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5;
        const heldY = handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5;
        const sized = resizeTurned(box, handle, 37, -21, degrees);
        const before = pointOf(box, heldX, heldY, degrees);
        const after = pointOf(sized, heldX, heldY, degrees);
        expect(after[0]).toBeCloseTo(before[0] ?? 0);
        expect(after[1]).toBeCloseTo(before[1] ?? 0);
      }
    }
    // Turned a quarter, its east side looks down the page: pulled down, it grows wider.
    const [, , width, height] = resizeTurned(box, 'e', 0, 40, 90);
    expect(width).toBeCloseTo(440);
    expect(height).toBeCloseTo(200);
    // A pull across it does nothing to that side.
    expect(resizeTurned(box, 'e', 40, 0, 90)[2]).toBeCloseTo(400);
  });

  it('keeps a turned picture in proportion, and a turned text at its height', () => {
    const [, , w, h] = resizeTurned(box, 'se', 60, 60, 45, 'locked');
    expect(w / h).toBeCloseTo(2);
    expect(resizeTurned(box, 'e', 30, 90, 20, 'width')[3]).toBe(200);
  });

  it('tells whether a point is in a turned box', () => {
    // Upright it reaches 200 either side of its middle (300, 200), and 100 above and below.
    expect(holdsTurned(box, 480, 200, 0)).toBe(true);
    expect(holdsTurned(box, 480, 200, 90)).toBe(false);
    expect(holdsTurned(box, 300, 380, 90)).toBe(true);
    expect(holdsTurned(box, 300, 380, 0)).toBe(false);
  });
});
