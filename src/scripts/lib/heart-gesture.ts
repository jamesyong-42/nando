/**
 * Recognises a heart drawn with the mouse, for the cursor's easter egg
 * (src/scripts/cursor.ts). The pen never lifts, so a heart is first a loop found in
 * the path (`closing`): what was drawn on the way to it does not count. The loop is then
 * laid over a few hearts, from every starting point, drawn either way round and tilted a
 * little (`align`), and must lie near one of them all the way round (`apart`). It also
 * has to show what makes a heart one: two lobes with a cleft between them, and a point
 * underneath (`form`).
 */

export interface Point {
  x: number;
  y: number;
  time: number;
}

export interface Place {
  x: number;
  y: number;
}

export const HEART = {
  /** The loop is read at this many points, evenly spaced along it. */
  samples: 128,
  /** A path keeps a point every so many pixels, for so long (ms). */
  every: 3,
  remembers: 6000,
  /** The least a heart measures across and down, in pixels. */
  smallest: 90,
  /** How far apart a loop's ends may lie, as a share of its diagonal. */
  closes: 0.14,
  /** How far a heart may lean, in radians. */
  leans: (32 * Math.PI) / 180,
  /** How far from the nearest of the hearts its outline may lie, on average, where the
   *  outline's points lie 1 from its middle. A circle lies 0.12 from a heart. */
  off: 0.08,
  /** Width to height, at least and at most. */
  slim: 0.6,
  broad: 1.8,
  /** How far the cleft dips under the lower lobe, at least, and under the top at most. */
  cleft: 0.05,
  deepest: 0.6,
  /** How wide the lowest sixth of it may be: a point, not a bowl. */
  point: 0.5,
} as const;

/** Adds a point to a path, if the pen has moved on, and forgets what is too old. */
export function extend(path: Point[], point: Point) {
  const last = path.at(-1);
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < HEART.every) return;
  path.push(point);
  let old = 0;
  while (old < path.length - 1 && point.time - (path[old]?.time ?? 0) > HEART.remembers) old++;
  if (old > 0) path.splice(0, old);
}

/**
 * Where a loop that ends at the path's end may begin: the points the pen has come back
 * to after going far enough round. The latest first, and three at most.
 */
export function closing(path: readonly Point[]): number[] {
  const end = path.at(-1);
  if (!end) return [];
  const starts: number[] = [];
  let left = end.x;
  let right = end.x;
  let top = end.y;
  let bottom = end.y;
  let length = 0;
  /** The nearest point of the stretch that is within reach now, and how near. */
  let best = -1;
  let nearest = Infinity;
  for (let index = path.length - 2; index >= 0 && starts.length < 3; index--) {
    const point = path[index];
    const next = path[index + 1];
    if (!point || !next) break;
    length += Math.hypot(next.x - point.x, next.y - point.y);
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
    const gap = Math.hypot(point.x - end.x, point.y - end.y);
    const within =
      length >= 3 * HEART.smallest && gap <= HEART.closes * Math.hypot(right - left, bottom - top);
    if (within && gap < nearest) {
      best = index;
      nearest = gap;
    }
    if (!within && best >= 0) {
      starts.push(best);
      best = -1;
      nearest = Infinity;
    }
  }
  if (best >= 0 && starts.length < 3) starts.push(best);
  return starts;
}

/** A closed outline at `count` points evenly spaced along it, from its first point. */
export function resample(points: readonly Place[], count: number): Place[] {
  const first = points[0];
  if (!first) return [];
  const round = [...points, first];
  let total = 0;
  for (let index = 1; index < round.length; index++) {
    const a = round[index - 1];
    const b = round[index];
    if (a && b) total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  const out: Place[] = [];
  if (total === 0) return Array.from({ length: count }, () => ({ x: first.x, y: first.y }));
  let walked = 0;
  let index = 1;
  for (let sample = 0; sample < count; sample++) {
    const wanted = (total * sample) / count;
    for (; index < round.length; index++) {
      const a = round[index - 1];
      const b = round[index];
      if (!a || !b) continue;
      const step = Math.hypot(b.x - a.x, b.y - a.y);
      if (walked + step >= wanted || index === round.length - 1) {
        const along = step > 0 ? Math.min(1, (wanted - walked) / step) : 0;
        out.push({ x: a.x + (b.x - a.x) * along, y: a.y + (b.y - a.y) * along });
        break;
      }
      walked += step;
    }
  }
  return out;
}

/** An outline about its own middle, at one size: its points lie 1 from there on average. */
function level(points: readonly Place[]): { points: Place[]; middle: Place; size: number } {
  let x = 0;
  let y = 0;
  for (const point of points) {
    x += point.x;
    y += point.y;
  }
  const middle = { x: x / points.length, y: y / points.length };
  let spread = 0;
  for (const point of points) spread += (point.x - middle.x) ** 2 + (point.y - middle.y) ** 2;
  const size = Math.sqrt(spread / points.length) || 1;
  return {
    points: points.map((point) => ({
      x: (point.x - middle.x) / size,
      y: (point.y - middle.y) / size,
    })),
    middle,
    size,
  };
}

/** The heart of the schoolbook, clockwise on the screen from its cleft. */
function classic(wide: number, slant: number): Place[] {
  return Array.from({ length: 240 }, (_, index) => {
    const t = (2 * Math.PI * index) / 240;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return { x: wide * 16 * Math.sin(t) ** 3 + slant * y, y };
  });
}

/** The heart as most hands draw it: two round lobes, and straight sides down to a point. */
function drawn(deep: number): Place[] {
  const reach = Math.hypot(1, deep);
  // Where a side leaves its lobe: the line from the point touches the circle there.
  const leaves = Math.atan2(-deep, -1) + Math.acos(1 / reach);
  const half: Place[] = [];
  for (let index = 0; index <= 60; index++) {
    const angle = Math.PI + ((leaves - Math.PI) * index) / 60;
    half.push({ x: 1 + Math.cos(angle), y: -Math.sin(angle) });
  }
  const other = half
    .slice(1)
    .reverse()
    .map((point) => ({ x: -point.x, y: point.y }));
  return [...half, { x: 0, y: deep }, ...other];
}

let hearts: Place[][] | undefined;
/** The hearts a loop is laid over, each at `HEART.samples` points. */
function templates(): Place[][] {
  hearts ??= [
    classic(1, 0),
    classic(0.78, 0),
    classic(1.25, 0),
    classic(1, 0.22),
    classic(1, -0.22),
    drawn(2.4),
    drawn(3.2),
  ].map((outline) => level(resample(outline, HEART.samples)).points);
  return hearts;
}

interface Fit {
  alike: number;
  /** The loop's point 0 lies on the heart's point `from`; `way` is 1 or -1 round it. */
  from: number;
  way: number;
  /** How far the loop has to be turned to stand as the heart does, in radians. */
  turn: number;
}

/**
 * Lays a levelled loop over a levelled heart: from every other starting point and both
 * ways round, turned as far as helps but no further than a heart may lean.
 */
function align(loop: readonly Place[], heart: readonly Place[]): Fit {
  const count = loop.length;
  let fit: Fit = { alike: -1, from: 0, way: 1, turn: 0 };
  for (const way of [1, -1]) {
    for (let from = 0; from < count; from += 2) {
      let along = 0;
      let across = 0;
      for (let index = 0; index < count; index += 2) {
        const p = loop[index];
        const t = heart[(((from + way * index) % count) + count) % count];
        if (!p || !t) continue;
        along += p.x * t.x + p.y * t.y;
        across += p.x * t.y - p.y * t.x;
      }
      const turn = Math.max(-HEART.leans, Math.min(HEART.leans, Math.atan2(across, along)));
      const alike = (along * Math.cos(turn) + across * Math.sin(turn)) / (count / 2);
      if (alike > fit.alike) fit = { alike, from, way, turn };
    }
  }
  return fit;
}

/**
 * How far two levelled outlines lie apart where they lie nearest: from each point of
 * either to the other, on average. Unlike `align`, this does not mind which point of
 * the one was drawn at which point of the other.
 */
function apart(loop: readonly Place[], heart: readonly Place[]): number {
  const one = (from: readonly Place[], to: readonly Place[]) => {
    let sum = 0;
    let count = 0;
    for (let index = 0; index < from.length; index += 2) {
      const p = from[index];
      if (!p) continue;
      let nearest = Infinity;
      for (const t of to) nearest = Math.min(nearest, (p.x - t.x) ** 2 + (p.y - t.y) ** 2);
      sum += Math.sqrt(nearest);
      count++;
    }
    return sum / Math.max(1, count);
  };
  return (one(loop, heart) + one(heart, loop)) / 2;
}

/** How deep the cleft of an upright outline is, and how wide its foot, in its own box. */
function form(points: readonly Place[]) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  const width = right - left || 1;
  const height = bottom - top || 1;
  // The outline's upper edge, column by column.
  const columns = 40;
  const edge = new Array<number>(columns).fill(Infinity);
  let footLeft = Infinity;
  let footRight = -Infinity;
  let lowest = 0.5;
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    if (!a || !b) continue;
    const steps = 6;
    for (let step = 0; step < steps; step++) {
      const u = (a.x + ((b.x - a.x) * step) / steps - left) / width;
      const v = (a.y + ((b.y - a.y) * step) / steps - top) / height;
      const column = Math.min(columns - 1, Math.floor(u * columns));
      edge[column] = Math.min(edge[column] ?? Infinity, v);
      if (v >= 5 / 6) {
        footLeft = Math.min(footLeft, u);
        footRight = Math.max(footRight, u);
      }
      if (v >= 0.999) lowest = u;
    }
  }
  // The cleft: the place in the upper edge that lies deepest under the tops on both sides.
  let cleft = 0;
  let dip = 0;
  for (let column = 1; column < columns - 1; column++) {
    const here = edge[column] ?? Infinity;
    if (!Number.isFinite(here)) continue;
    const before = Math.min(...edge.slice(0, column));
    const after = Math.min(...edge.slice(column + 1));
    const under = here - Math.max(before, after);
    if (under > cleft) {
      cleft = under;
      dip = here;
    }
  }
  return { width, height, cleft, dip, foot: footRight - footLeft, lowest };
}

export interface Verdict {
  heart: boolean;
  /** What it lacked, if it is none. */
  lacks: string;
  /** What was measured: how far from a heart it lies, how far it leans, its cleft and
   *  its foot. */
  off: number;
  lean: number;
  cleft: number;
  foot: number;
  /** How far apart its ends were left, in pixels, and when the loop was begun. */
  gap: number;
  since: number;
  /** Its middle and the size of its box, upright, in pixels. */
  middle: Place;
  width: number;
  height: number;
  /** The loop as drawn, at `HEART.samples` points, and the heart it is most like,
   *  lying on it point for point. */
  outline: Place[];
  ideal: Place[];
}

/** Judges one loop of a path: the points from `start` to the end. */
export function judge(path: readonly Point[], start = 0): Verdict {
  const loop = path.slice(start);
  const first = loop[0];
  const last = loop.at(-1);
  const outline = resample(loop, HEART.samples);
  const levelled = level(outline);
  let fit: Fit = { alike: -1, from: 0, way: 1, turn: 0 };
  let like: readonly Place[] = [];
  let off = Infinity;
  let upright: Place[] = levelled.points;
  for (const heart of templates()) {
    const found = align(levelled.points, heart);
    const c = Math.cos(found.turn);
    const s = Math.sin(found.turn);
    const stood = levelled.points.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
    const away = apart(stood, heart);
    if (away < off) {
      off = away;
      fit = found;
      like = heart;
      upright = stood;
    }
  }
  const cos = Math.cos(fit.turn);
  const sin = Math.sin(fit.turn);
  const shape = form(upright);
  const width = shape.width * levelled.size;
  const height = shape.height * levelled.size;
  const count = outline.length;
  const ideal = outline.map((_, index) => {
    const t = like[(((fit.from + fit.way * index) % count) + count) % count] ?? { x: 0, y: 0 };
    return {
      x: levelled.middle.x + (t.x * cos + t.y * sin) * levelled.size,
      y: levelled.middle.y + (-t.x * sin + t.y * cos) * levelled.size,
    };
  });
  const lacks =
    loop.length < 16
      ? 'points'
      : width < HEART.smallest || height < HEART.smallest
        ? 'size'
        : width / height < HEART.slim || width / height > HEART.broad
          ? 'proportion'
          : off > HEART.off
            ? 'likeness'
            : shape.cleft < HEART.cleft || shape.dip > HEART.deepest
              ? 'cleft'
              : shape.foot > HEART.point || Math.abs(shape.lowest - 0.5) > 0.3
                ? 'point'
                : '';
  return {
    heart: lacks === '',
    lacks,
    off,
    lean: -fit.turn,
    cleft: shape.cleft,
    foot: shape.foot,
    gap: first && last ? Math.hypot(last.x - first.x, last.y - first.y) : 0,
    since: first?.time ?? 0,
    middle: levelled.middle,
    width,
    height,
    outline,
    ideal,
  };
}

/**
 * The heart the path has just closed, if it has: the best of the loops that end where
 * the pen is. Otherwise the verdict on the likeliest loop, or nothing if there is none.
 */
export function readHeart(path: readonly Point[]): Verdict | undefined {
  let best: Verdict | undefined;
  for (const start of closing(path)) {
    const verdict = judge(path, start);
    if (verdict.heart && (!best?.heart || verdict.off < best.off)) best = verdict;
    else if (!best?.heart && (!best || verdict.off < best.off)) best = verdict;
  }
  return best;
}
