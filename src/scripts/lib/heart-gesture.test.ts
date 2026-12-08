import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';
import recorded from './heart-drawings.json';
import { closing, extend, HEART, judge, readHeart, resample, type Point } from './heart-gesture';

/**
 * What a hand drew with a mouse, as `?heart=debug` saves it: whether it was meant as a
 * heart, and the pen's path as x, y and milliseconds. Hearts, and what must not pass for
 * one: circles, petals, triangles with a dip in their top, scribbles. Add to them before
 * changing a limit.
 */
const drawings = z
  .array(
    z.object({
      heart: z.boolean(),
      path: z.array(z.tuple([z.number(), z.number(), z.number()])),
    }),
  )
  .parse(recorded);

/** A recorded drawing as the cursor's pen, or as the other hand would have drawn it. */
function pen(drawing: (typeof drawings)[number], mirrored = false): Point[] {
  const path: Point[] = [];
  for (const [x, y, time] of drawing.path) extend(path, { x: mirrored ? 2000 - x : x, y, time });
  return path;
}

interface Place {
  x: number;
  y: number;
}

/** Outlines one unit or so across, clockwise on the screen (y grows downwards). */
const shapes = {
  /** The heart of the schoolbook, from its cleft. */
  heart: (): Place[] =>
    Array.from({ length: 200 }, (_, index) => {
      const t = (2 * Math.PI * index) / 200;
      return {
        x: Math.sin(t) ** 3,
        y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16,
      };
    }),
  circle: (): Place[] =>
    Array.from({ length: 160 }, (_, index) => ({
      x: Math.cos((2 * Math.PI * index) / 160),
      y: Math.sin((2 * Math.PI * index) / 160),
    })),
  /** A drop, its point down: a heart without a cleft. */
  drop: (): Place[] =>
    Array.from({ length: 160 }, (_, index) => {
      const t = (2 * Math.PI * index) / 160;
      return { x: 1.2 * Math.sin(t) * Math.sin(t / 2) ** 2, y: Math.cos(t) };
    }),
  /** A cardioid, its cleft up: a heart without a point. */
  cardioid: (): Place[] =>
    Array.from({ length: 200 }, (_, index) => {
      const t = (2 * Math.PI * index) / 200;
      return { x: (1 - Math.cos(t)) * Math.sin(t), y: (1 - Math.cos(t)) * Math.cos(t) };
    }),
  eight: (): Place[] =>
    Array.from({ length: 200 }, (_, index) => {
      const t = (2 * Math.PI * index) / 200;
      return { x: 0.6 * Math.sin(2 * t), y: Math.sin(t) };
    }),
  triangle: () => corners([-1, -1], [1, -1], [0, 1]),
  square: () => corners([-1, -1], [1, -1], [1, 1], [-1, 1]),
  /** Two peaks with a notch between them, on a flat foot. */
  crown: () => corners([-1, -1], [0, -0.2], [1, -1], [1, 1], [-1, 1]),
  star: () =>
    corners(
      ...Array.from({ length: 10 }, (_, index): [number, number] => {
        const angle = (Math.PI * index) / 5 - Math.PI / 2;
        const radius = index % 2 ? 0.45 : 1;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      }),
    ),
};

function corners(...at: [number, number][]): Place[] {
  return at.flatMap(([x, y], index) => {
    const [toX, toY] = at[(index + 1) % at.length] ?? [x, y];
    return Array.from({ length: 30 }, (_, step) => ({
      x: x + ((toX - x) * step) / 30,
      y: y + ((toY - y) * step) / 30,
    }));
  });
}

/** The same numbers at every run. */
function dice(seed: number) {
  let state = seed;
  return (from = 0, to = 1) => {
    state = (state * 16807) % 2147483647;
    return from + ((to - from) * state) / 2147483647;
  };
}

interface Hand {
  size?: number;
  /** Degrees. */
  tilt?: number;
  /** How far the pen travels to the outline first, and on from it afterwards, in pixels. */
  approach?: number;
  leave?: number;
  /** Which point of the outline the pen starts at (0…1), and whether it goes the other way. */
  start?: number;
  backwards?: boolean;
  /** How much of the outline is drawn: under 1 leaves it open, over 1 goes past the start. */
  round?: number;
}

/** An outline as the pen draws it: a point every six milliseconds. */
function draw(outline: Place[], hand: Hand = {}): Point[] {
  const { size = 240, tilt = 0, approach = 0, leave = 0, start = 0, round = 1 } = hand;
  const angle = (tilt * Math.PI) / 180;
  const count = outline.length;
  const placed = outline.map((point) => ({
    x: 600 + (size / 2) * (point.x * Math.cos(angle) - point.y * Math.sin(angle)),
    y: 450 + (size / 2) * (point.x * Math.sin(angle) + point.y * Math.cos(angle)),
  }));
  const from = Math.floor(start * count);
  const order = Array.from({ length: Math.floor(count * round) + 1 }, (_, index) => {
    const at = hand.backwards ? from - index : from + index;
    return placed[((at % count) + count) % count] ?? { x: 0, y: 0 };
  });
  const first = order[0] ?? { x: 0, y: 0 };
  const last = order.at(-1) ?? first;
  const way = (to: Place, length: number, towards: boolean) => {
    const steps = Math.floor(length / 6);
    return Array.from({ length: steps }, (_, index) => {
      const far = towards ? 1 - index / steps : (index + 1) / steps;
      return { x: to.x - length * far, y: to.y + 0.4 * length * far };
    });
  };
  const path: Point[] = [];
  let time = 0;
  for (const point of [...way(first, approach, true), ...order, ...way(last, leave, false)]) {
    extend(path, { ...point, time: (time += 6) });
  }
  return path;
}

/** A wobble of the hand: the outline's points moved by a few slow waves. */
function wobbly(outline: Place[], by: number, roll: ReturnType<typeof dice>): Place[] {
  const waves = Array.from({ length: 8 }, () => roll(-1, 1));
  return outline.map((point, index) => {
    const turn = (2 * Math.PI * index) / outline.length;
    const wave = (a: number, b: number, c: number, d: number) =>
      by *
      ((waves[a] ?? 0) * Math.sin(2 * turn + 3 * (waves[b] ?? 0)) +
        (waves[c] ?? 0) * Math.sin(3 * turn + 3 * (waves[d] ?? 0)));
    return { x: point.x + wave(0, 1, 2, 3), y: point.y + wave(4, 5, 6, 7) };
  });
}

/** Whether the cursor would have seen a heart: it looks at every point of the pen. */
function seen(path: readonly Point[]): boolean {
  for (let end = 16; end <= path.length; end++) {
    if (readHeart(path.slice(0, end))?.heart) return true;
  }
  return false;
}

describe('readHeart', () => {
  it('recognises a heart drawn with the mouse', () => {
    expect(seen(draw(shapes.heart()))).toBe(true);
  });

  it('wherever the pen starts on it, and whichever way round it goes', () => {
    for (const start of [0.1, 0.3, 0.5, 0.8]) {
      expect(seen(draw(shapes.heart(), { start }))).toBe(true);
      expect(seen(draw(shapes.heart(), { start, backwards: true }))).toBe(true);
    }
  });

  it('whatever the pen drew on its way there', () => {
    expect(seen(draw(shapes.heart(), { approach: 500 }))).toBe(true);
    expect(seen(draw(shapes.heart(), { approach: 300, start: 0.5, leave: 400 }))).toBe(true);
  });

  it('leaning, but not lying on its side or upside down', () => {
    for (const tilt of [-35, -12, 12, 35]) expect(seen(draw(shapes.heart(), { tilt }))).toBe(true);
    for (const tilt of [-90, 90, 180]) expect(seen(draw(shapes.heart(), { tilt }))).toBe(false);
  });

  it('drawn past its start', () => {
    expect(seen(draw(shapes.heart(), { round: 1.15 }))).toBe(true);
  });

  it('drawn by an unsteady hand', () => {
    const roll = dice(7);
    let recognised = 0;
    for (let index = 0; index < 20; index++) {
      const outline = wobbly(shapes.heart(), roll(0.01, 0.05), roll);
      const hand = {
        size: roll(130, 460),
        tilt: roll(-18, 18),
        start: roll(),
        backwards: roll() < 0.5,
        approach: roll(0, 400),
        round: roll(1, 1.1),
      };
      if (seen(draw(outline, hand))) recognised++;
    }
    expect(recognised).toBeGreaterThanOrEqual(18);
  });

  it('ignores hearts that are too small', () => {
    expect(seen(draw(shapes.heart(), { size: HEART.smallest * 0.8 }))).toBe(false);
  });

  it('ignores a heart left open', () => {
    expect(seen(draw(shapes.heart(), { round: 0.6 }))).toBe(false);
  });

  it.each(['circle', 'drop', 'cardioid', 'eight', 'triangle', 'square', 'crown', 'star'] as const)(
    'ignores a %s, however it is drawn',
    (name) => {
      const roll = dice(11);
      for (let index = 0; index < 6; index++) {
        const outline = wobbly(shapes[name](), roll(0, 0.03), roll);
        const hand = { size: roll(130, 460), tilt: roll(-180, 180), start: roll(), round: 1.08 };
        expect(seen(draw(outline, hand))).toBe(false);
      }
    },
  );

  it('has nothing to say of a path that closes no loop', () => {
    expect(readHeart([])).toBeUndefined();
    expect(readHeart(draw(shapes.heart(), { round: 0.4 }))).toBeUndefined();
  });
});

describe('drawings by hand', () => {
  // The fourth is the one heart that is not seen: its right side stops well short of the
  // point, and one lobe is half the other's size.
  const unseen = [3];
  const hearts = drawings.map((drawing, index) => ({ drawing, index }));

  it('hearts are recognised', () => {
    const missed = hearts.filter(({ drawing }) => drawing.heart && !seen(pen(drawing)));
    expect(missed.map(({ index }) => index)).toEqual(unseen);
  });

  it('and as the other hand draws them', () => {
    const missed = hearts.filter(({ drawing }) => drawing.heart && !seen(pen(drawing, true)));
    expect(missed.map(({ index }) => index)).toEqual(unseen);
  });

  it('and what was not meant as one is not', () => {
    const taken = hearts.filter(({ drawing }) => !drawing.heart && seen(pen(drawing)));
    expect(taken.map(({ index }) => index)).toEqual([]);
  });
});

describe('judge', () => {
  it('says what a loop lacks', () => {
    expect(judge(draw(shapes.heart())).lacks).toBe('');
    expect(judge(draw(shapes.heart(), { size: 60 })).lacks).toBe('size');
    expect(judge(draw(shapes.circle())).lacks).toBe('cleft');
    expect(judge(draw(shapes.star())).lacks).toBe('likeness');
  });

  it('does not lay a loop without a cleft over the hearts, unless asked to', () => {
    const circle = draw(shapes.circle());
    expect(judge(circle).off).toBe(Infinity);
    expect(judge(circle, 0, true).off).toBeGreaterThan(HEART.off);
    expect(judge(circle, 0, true).lacks).toBe('cleft');
  });

  it('lays the heart it is most like over the loop, point for point', () => {
    const verdict = judge(draw(shapes.heart(), { start: 0.3, tilt: 10 }));
    expect(verdict.outline).toHaveLength(HEART.samples);
    expect(verdict.ideal).toHaveLength(HEART.samples);
    const apart = verdict.outline.map((point, index) => {
      const to = verdict.ideal[index] ?? point;
      return Math.hypot(point.x - to.x, point.y - to.y);
    });
    expect(Math.max(...apart)).toBeLessThan(0.1 * verdict.width);
    // A lean can as well be read as a slant: the two together stand the heart up.
    expect(Math.abs((verdict.lean * 180) / Math.PI - 10)).toBeLessThan(6);
  });
});

describe('closing', () => {
  it('finds where the loop began, after what led to it', () => {
    const path = draw(shapes.circle(), { approach: 400 });
    const [start] = closing(path);
    const begun = path[start ?? -1];
    const end = path.at(-1);
    expect(begun && end && Math.hypot(begun.x - end.x, begun.y - end.y)).toBeLessThan(6);
    expect(start).toBeGreaterThan(50);
  });

  it('finds none in a line', () => {
    const line = Array.from({ length: 200 }, (_, index) => ({ x: index * 4, y: 100, time: index }));
    expect(closing(line)).toEqual([]);
  });
});

describe('extend', () => {
  it('keeps a point only where the pen has moved on, and forgets what is old', () => {
    const path: Point[] = [];
    expect(extend(path, { x: 0, y: 0, time: 0 })).toBe(true);
    expect(extend(path, { x: 1, y: 1, time: 10 })).toBe(false);
    expect(extend(path, { x: 10, y: 0, time: 20 })).toBe(true);
    expect(path).toHaveLength(2);
    extend(path, { x: 20, y: 0, time: HEART.remembers + 15 });
    expect(path.map((point) => point.x)).toEqual([10, 20]);
  });
});

describe('resample', () => {
  it('spaces points evenly along the closed outline', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 },
    ];
    expect(resample(square, 8)).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 10, y: 10 },
      { x: 5, y: 10 },
      { x: 0, y: 10 },
      { x: 0, y: 5 },
    ]);
  });
});
