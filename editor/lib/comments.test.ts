import { describe, expect, it } from 'vitest';
import { comment as kept, draft, heading } from './comment-fixture.ts';
import { comment as shape, draft as draftShape, type Mark, type Point } from './comment-schema.ts';
import {
  ahead,
  AHEAD,
  bounds,
  boxBetween,
  counted,
  inWindow,
  moved,
  nextId,
  pinOf,
  scrollFor,
  shapeOf,
  shareIn,
  simplify,
  STROKE_POINTS,
  summary,
  toUnits,
} from './comments.ts';

const circle = (count: number, radius = 100): Point[] =>
  Array.from({ length: count + 1 }, (_, at) => {
    const turn = (at / count) * Math.PI * 2;
    return [200 + radius * Math.cos(turn), 200 + radius * Math.sin(turn)];
  });

describe('the record', () => {
  it('takes a comment with a mark of every kind, and what the editor sends of it', () => {
    expect(shape.safeParse(kept).success).toBe(true);
    expect(draftShape.safeParse(draft).success).toBe(true);
  });

  it('takes none without a mark, and nothing it does not know', () => {
    expect(draftShape.safeParse({ ...draft, marks: [] }).success).toBe(false);
    expect(draftShape.safeParse({ ...draft, more: true }).success).toBe(false);
    expect(
      draftShape.safeParse({ ...draft, frame: { ...draft.frame, path: 'https://elsewhere/' } })
        .success,
    ).toBe(false);
  });
});

describe('measures', () => {
  it('bounds points, and makes a box of two corners whichever way it was dragged', () => {
    expect(
      bounds([
        [5, 9],
        [1, 2],
        [7, 3],
      ]),
    ).toEqual([1, 2, 6, 7]);
    expect(boxBetween([10, 40], [4, 2])).toEqual([4, 2, 6, 38]);
  });

  it('says how much of one box lies in another', () => {
    expect(shareIn([0, 0, 10, 10], [5, 0, 10, 10])).toBe(0.5);
    expect(shareIn([0, 0, 10, 10], [20, 20, 5, 5])).toBe(0);
    // A line has no area: it counts by its middle.
    expect(shareIn([0, 5, 10, 0], [0, 0, 10, 10])).toBe(1);
  });

  it('turns window pixels into canvas units', () => {
    expect(toUnits([100, 200, 400, 300], { selector: 'a', left: 0, top: -500, unit: 2 })).toEqual([
      50, 350, 200, 150,
    ]);
    expect(toUnits([1, 2, 3, 4], undefined)).toBeUndefined();
  });
});

describe('strokes', () => {
  it('keeps a stroke’s ends and shape with far fewer points', () => {
    const drawn = circle(2000);
    const thinned = simplify(drawn);
    expect(thinned.length).toBeLessThanOrEqual(STROKE_POINTS);
    expect(thinned.length).toBeGreaterThan(12);
    expect(thinned[0]).toEqual([300, 200]);
    // To within the pixel or two a thinner line may cut a curve's corner by.
    const [left, top, width, height] = bounds(thinned);
    for (const [value, drawnAt] of [
      [left, 100],
      [top, 100],
      [width, 200],
      [height, 200],
    ] as const) {
      expect(Math.abs(value - drawnAt)).toBeLessThanOrEqual(2);
    }
  });

  it('leaves a straight line as its two ends', () => {
    expect(simplify(Array.from({ length: 50 }, (_, at): Point => [at * 4, 10]))).toEqual([
      [0, 10],
      [196, 10],
    ]);
  });

  it('says what a drawing looks like', () => {
    expect(shapeOf([circle(40)])).toBe('a closed loop');
    expect(
      shapeOf([
        [
          [0, 0],
          [300, 4],
        ],
      ]),
    ).toBe('a line across');
    expect(
      shapeOf([
        [
          [0, 0],
          [3, 300],
        ],
      ]),
    ).toBe('a line down');
    expect(shapeOf([[[5, 5]]])).toBe('a dot');
    expect(shapeOf([circle(10), circle(10)])).toBe('2 strokes');
    const scribble = Array.from({ length: 60 }, (_, at): Point => [at % 2 ? 0 : 80, at * 2]);
    expect(shapeOf([scribble])).toBe('a scribble');
  });
});

describe('an arrow’s way on', () => {
  it('goes on from the head the way the arrow points, nearest first', () => {
    const points = ahead([100, 400], [100, 200]);
    expect(points[0]).toEqual({ at: [100, 197], by: 3 });
    expect(points.every(({ at }) => at[0] === 100 && at[1] < 200)).toBe(true);
    expect(points.at(-1)?.by).toBe(AHEAD);
    // Aslant, each point is as far from the head as it says.
    for (const { at, by } of ahead([0, 0], [30, 40])) {
      expect(Math.hypot(at[0] - 30, at[1] - 40)).toBeCloseTo(by);
    }
  });

  it('is followed no further than the arrow is long', () => {
    expect(ahead([0, 0], [20, 0]).at(-1)).toEqual({ at: [38, 0], by: 18 });
    expect(ahead([0, 0], [4, 0])).toEqual([]);
    expect(ahead([5, 5], [5, 5])).toEqual([]);
  });
});

describe('marks', () => {
  const [element, note, arrow, box, pen] = draft.marks as [Mark, Mark, Mark, Mark, Mark];

  it('puts each mark’s number where the mark starts', () => {
    expect(pinOf(element)).toEqual([500, 200]);
    expect(pinOf(note)).toEqual([300, 350]);
    expect(pinOf(arrow)).toEqual([300, 400]);
    expect(pinOf(box)).toEqual([80, 180]);
    expect(pinOf(pen)).toEqual([10, 10]);
  });

  it('moves what was drawn, and leaves an element’s mark on its element', () => {
    expect(moved(note, 10, -5)).toMatchObject({ at: [310, 345] });
    expect(moved(arrow, 10, 10)).toMatchObject({ from: [310, 410], to: [210, 110] });
    expect(moved(box, 1, 2)).toMatchObject({ box: [81, 182, 440, 340] });
    expect(moved(element, 50, 50)).toBe(element);
  });

  it('lays a comment’s marks out in a window of another width and scroll', () => {
    // Half as wide: the page is laid out at half the size, and scrolled half as far.
    expect(scrollFor(kept.frame, 500)).toBe(250);
    const [, small] = inWindow(kept, 500, 250);
    expect(small).toMatchObject({ at: [150, 175] });
    // The same window, scrolled on by 100.
    const [picked, same] = inWindow(kept, 1000, 600);
    expect(same).toMatchObject({ at: [300, 250] });
    expect(picked).toMatchObject({ element: { box: [100, 100, 400, 300] } });
  });

  it('lists a comment by what it says first, or by what it holds', () => {
    expect(summary(draft.marks)).toBe('Make it larger.');
    expect(
      summary([
        { ...box, text: '' },
        { ...pen, text: '  ' },
      ]),
    ).toBe('a box, a drawing');
    expect(counted(draft.marks)).toBe('a picked element, a note, an arrow, a box, a drawing');
    expect(counted([note, note, { kind: 'element', id: 'z', text: '', element: heading }])).toBe(
      'a picked element, 2 notes',
    );
    expect(summary([{ ...note, text: 'x'.repeat(200) }])).toHaveLength(89);
  });

  it('never gives a number twice', () => {
    expect(nextId([])).toBe(1);
    expect(nextId([1, 2, 7])).toBe(8);
  });
});
