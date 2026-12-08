/**
 * Recognises a heart drawn with the mouse, for the cursor's easter egg
 * (src/scripts/cursor.ts). The pen never lifts, so a heart is first a loop found in
 * the path (`closing`): what was drawn on the way to it does not count. The loop is then
 * laid over a few hearts, from every starting point and drawn either way round, each
 * leant, slanted and stretched to fit as a hand does (`align`), and must lie near one
 * of them all the way round. It also has to show what makes a heart one: a cleft between
 * two lobes (`dent`), and a point underneath (`foot`).
 *
 * The limits were set on drawings by hand, hearts and what was not meant as one
 * (heart-drawings.json, beside the tests), and on shapes that must not pass.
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
  /** How far a heart may lean, in radians; how far it may slant, as a share of its height;
   *  and how much wider or narrower than the schoolbook's it may be. */
  leans: (40 * Math.PI) / 180,
  slants: 0.55,
  stretches: 1.6,
  /** How often the lay of a heart on a loop is mended. */
  mends: 3,
  /** How many points along the heart a point of the loop may lie from its opposite. */
  slips: 10,
  /** How far from the nearest of the hearts its outline may lie, on average, where the
   *  outline's points lie 1 from its middle. Hearts drawn by hand lie 0.04 to 0.07 from
   *  one, a circle 0.1. */
  off: 0.075,
  /** How deep the cleft is at least: how far the outline's deepest dent lies inside its
   *  hull, against the hull's size (hearts drawn by hand: 0.2 to 0.43). And how far
   *  under the top it reaches at most. */
  cleft: 0.18,
  deepest: 0.6,
  /** A loop that lies further from a heart than `sure` has to show a deeper cleft for
   *  it: by `deeper` for each 1 it lies further off. A triangle with a dip in its top
   *  lies as near a heart as a sloppy heart does, but a sloppy heart's cleft is deep. */
  sure: 0.05,
  deeper: 4,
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
function classic(): Place[] {
  return Array.from({ length: 240 }, (_, index) => {
    const t = (2 * Math.PI * index) / 240;
    return {
      x: 16 * Math.sin(t) ** 3,
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
    };
  });
}

/**
 * The heart as most hands draw it: two round lobes that meet in the cleft, and straight
 * sides down to a point. The lobes need not be of a size: a hand often makes one larger.
 */
function drawn(deep: number, left = 1, right = 1): Place[] {
  /** One lobe from the cleft over its top to where its side leaves it: the line from the
   *  point touches the circle there. */
  const lobe = (radius: number) => {
    const leaves = Math.atan2(-deep, -radius) + Math.acos(radius / Math.hypot(radius, deep));
    return Array.from({ length: 61 }, (_, index) => {
      const angle = Math.PI + ((leaves - Math.PI) * index) / 60;
      return { x: radius * (1 + Math.cos(angle)), y: -radius * Math.sin(angle) };
    });
  };
  const other = lobe(left)
    .slice(1)
    .reverse()
    .map((point) => ({ x: -point.x, y: point.y }));
  return [...lobe(right), { x: 0, y: deep }, ...other];
}

interface Heart {
  points: Place[];
  /** The sums of xx, xy and yy over the points a loop is first laid on (every other one). */
  spread: [number, number, number];
}

let hearts: Heart[] | undefined;
/** The hearts a loop is laid over, each at `HEART.samples` points. */
function templates(): Heart[] {
  hearts ??= [classic(), drawn(2.4), drawn(3.2), drawn(2.6, 0.7, 1.3), drawn(2.6, 1.3, 0.7)].map(
    (outline) => {
      const points = level(resample(outline, HEART.samples)).points;
      const spread: [number, number, number] = [0, 0, 0];
      for (let index = 0; index < points.length; index += 2) {
        const point = points[index];
        if (!point) continue;
        spread[0] += point.x * point.x;
        spread[1] += point.x * point.y;
        spread[2] += point.y * point.y;
      }
      return { points, spread };
    },
  );
  return hearts;
}

/**
 * How a heart is laid on a loop: turned by `turn`, then slanted, stretched and sized.
 * A point (x, y) of the heart lies at `size` × (`stretch` x + `slant` y, y), turned.
 */
interface Lay {
  turn: number;
  slant: number;
  stretch: number;
  size: number;
  /** How much of the loop it accounts for; the more the better. */
  holds: number;
}

/**
 * The best way to lay a heart on a loop, given the sums over their paired points:
 * `m` of loop × heart (xx, xy, yx, yy) and `s` of heart × heart (xx, xy, yy). Least
 * squares, with the lean, the slant and the stretch held within what a heart may have.
 */
function lay(
  m: readonly [number, number, number, number],
  s: readonly [number, number, number],
): Lay | undefined {
  const det = s[0] * s[2] - s[1] * s[1];
  if (det <= 0) return undefined;
  // The first column of the unbound fit says how far the heart is turned.
  const free = Math.atan2(m[2] * s[2] - m[3] * s[1], m[0] * s[2] - m[1] * s[1]);
  const turn = Math.max(-HEART.leans, Math.min(HEART.leans, free));
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // The loop stood up; across is then fitted on both of the heart's axes, down on one.
  const xx = cos * m[0] + sin * m[2];
  const xy = cos * m[1] + sin * m[3];
  const yy = -sin * m[1] + cos * m[3];
  const down = yy / s[2];
  if (down <= 0) return undefined;
  const wide = (xx * s[2] - xy * s[1]) / det / down;
  const leant = (xy * s[0] - xx * s[1]) / det / down;
  const stretch = Math.max(1 / HEART.stretches, Math.min(HEART.stretches, wide));
  const slant = Math.max(-HEART.slants, Math.min(HEART.slants, leant));
  const shared = stretch * xx + slant * xy + yy;
  const own = stretch * stretch * s[0] + 2 * stretch * slant * s[1] + slant * slant * s[2] + s[2];
  if (shared <= 0 || own <= 0) return undefined;
  return { turn, slant, stretch, size: shared / own, holds: (shared * shared) / own };
}

/** A heart's points as a lay puts them on the loop. */
function laid(heart: readonly Place[], by: Lay): Place[] {
  const cos = Math.cos(by.turn);
  const sin = Math.sin(by.turn);
  return heart.map((point) => {
    const x = by.size * (by.stretch * point.x + by.slant * point.y);
    const y = by.size * point.y;
    return { x: x * cos - y * sin, y: x * sin + y * cos };
  });
}

/** The point of an outline nearest to a place: which, and how far off, squared. */
function nearest(place: Place, outline: readonly Place[]): { index: number; gap: number } {
  let index = 0;
  let gap = Infinity;
  for (let other = 0; other < outline.length; other++) {
    const point = outline[other];
    if (!point) continue;
    const far = (place.x - point.x) ** 2 + (place.y - point.y) ** 2;
    if (far < gap) {
      gap = far;
      index = other;
    }
  }
  return { index, gap };
}

interface Fit extends Lay {
  /** The loop's point 0 lies on the heart's point `from`; `way` is 1 or -1 round it. */
  from: number;
  way: number;
  /** How far the loop lies from the heart so laid: see `HEART.off`. */
  off: number;
  /** The heart as laid, about the loop's middle, where the loop's points lie 1 from it. */
  ideal: Place[];
}

/**
 * Lays a heart over a levelled loop. First point for point: from every other starting
 * point and both ways round, as `lay` puts it. A hand slants and stretches a heart, so
 * the points do not stay opposite each other; the lay is then mended a few times from
 * the points that lie nearest each other. What is left between the two is `off`.
 */
function align(loop: readonly Place[], heart: Heart): Fit | undefined {
  const count = loop.length;
  let best: Lay | undefined;
  let from = 0;
  let way = 1;
  for (const round of [1, -1]) {
    for (let start = 0; start < count; start += 2) {
      const m: [number, number, number, number] = [0, 0, 0, 0];
      for (let index = 0; index < count; index += 2) {
        const p = loop[index];
        const t = heart.points[(((start + round * index) % count) + count) % count];
        if (!p || !t) continue;
        m[0] += p.x * t.x;
        m[1] += p.x * t.y;
        m[2] += p.y * t.x;
        m[3] += p.y * t.y;
      }
      const found = lay(m, heart.spread);
      if (found && (!best || found.holds > best.holds)) {
        best = found;
        from = start;
        way = round;
      }
    }
  }
  if (!best) return undefined;

  let now = { lay: best, ideal: laid(heart.points, best) };
  let kept = now;
  let off = Infinity;
  for (let mend = 0; ; mend++) {
    const m: [number, number, number, number] = [0, 0, 0, 0];
    const s: [number, number, number] = [0, 0, 0];
    let sum = 0;
    let pairs = 0;
    const pair = (p: Place, t: Place, gap: number) => {
      m[0] += p.x * t.x;
      m[1] += p.x * t.y;
      m[2] += p.y * t.x;
      m[3] += p.y * t.y;
      s[0] += t.x * t.x;
      s[1] += t.x * t.y;
      s[2] += t.y * t.y;
      sum += Math.sqrt(gap);
      pairs++;
    };
    // Each point of the loop with the nearest of the heart's, and the other way about.
    for (let index = 0; index < count; index += 2) {
      const p = loop[index];
      const at = p && nearest(p, now.ideal);
      const t = at && heart.points[at.index];
      if (p && at && t) pair(p, t, at.gap);
    }
    for (let index = 0; index < count; index += 2) {
      const t = now.ideal[index];
      const own = heart.points[index];
      const at = t && nearest(t, loop);
      const p = at && loop[at.index];
      if (at && p && own) pair(p, own, at.gap);
    }
    const apart = sum / Math.max(1, pairs);
    // A mend that leaves the two further apart is not kept.
    if (apart >= off) break;
    off = apart;
    kept = now;
    const mended = mend < HEART.mends ? lay(m, s) : undefined;
    if (!mended) break;
    now = { lay: mended, ideal: laid(heart.points, mended) };
  }
  return { ...kept.lay, from, way, off, ideal: kept.ideal };
}

/** The corners of the smallest outline without a dent that holds all the points. */
function hull(points: readonly Place[]): Place[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const turns = (o: Place, a: Place, b: Place) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (from: readonly Place[]) => {
    const edge: Place[] = [];
    for (const point of from) {
      for (;;) {
        const a = edge.at(-2);
        const b = edge.at(-1);
        if (!a || !b || turns(a, b, point) > 0) break;
        edge.pop();
      }
      edge.push(point);
    }
    return edge.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/**
 * The cleft of an upright outline: its deepest dent, which is as far as any of its
 * points lies inside its hull. `depth` is against the hull's size (the root of its
 * area), `under` is how far below the top the dent reaches, as a share of the height.
 * Also the size of the outline's box.
 */
function dent(points: readonly Place[]) {
  let top = Infinity;
  let bottom = -Infinity;
  let left = Infinity;
  let right = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  const width = right - left || 1;
  const height = bottom - top || 1;
  const round = hull(points);
  let area = 0;
  let depth = 0;
  let under = 0;
  round.forEach((a, index) => {
    const b = round[(index + 1) % round.length];
    if (b) area += (a.x * b.y - b.x * a.y) / 2;
  });
  for (const point of points) {
    let inside = Infinity;
    round.forEach((a, index) => {
      const b = round[(index + 1) % round.length];
      if (!b) return;
      const x = b.x - a.x;
      const y = b.y - a.y;
      const along = Math.max(
        0,
        Math.min(1, ((point.x - a.x) * x + (point.y - a.y) * y) / (x * x + y * y || 1)),
      );
      inside = Math.min(inside, Math.hypot(point.x - a.x - along * x, point.y - a.y - along * y));
    });
    if (Number.isFinite(inside) && inside > depth) {
      depth = inside;
      under = (point.y - top) / height;
    }
  }
  return { width, height, depth: depth / Math.sqrt(Math.abs(area) || 1), under };
}

/**
 * The foot of an upright outline: how wide its lowest sixth is, and where across its
 * very lowest point lies, both as shares of the width.
 */
function foot(points: readonly Place[]) {
  let top = Infinity;
  let bottom = -Infinity;
  let left = Infinity;
  let right = -Infinity;
  for (const point of points) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  const width = right - left || 1;
  const height = bottom - top || 1;
  let from = Infinity;
  let to = -Infinity;
  let lowest = 0.5;
  for (let index = 0; index < points.length; index++) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    if (!a || !b) continue;
    const steps = 6;
    for (let step = 0; step < steps; step++) {
      const u = (a.x + ((b.x - a.x) * step) / steps - left) / width;
      const v = (a.y + ((b.y - a.y) * step) / steps - top) / height;
      if (v >= 5 / 6) {
        from = Math.min(from, u);
        to = Math.max(to, u);
      }
      if (v >= 0.999) lowest = u;
    }
  }
  return { wide: to - from, lowest };
}

export interface Verdict {
  heart: boolean;
  /** What it lacked, if it is none. */
  lacks: string;
  /** What was measured: how far from a heart it lies, how far it leans, its cleft and
   *  its foot. */
  off: number;
  lean: number;
  slant: number;
  stretch: number;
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
  let fit: Fit | undefined;
  for (const heart of templates()) {
    const found = align(levelled.points, heart);
    if (found && (!fit || found.off < fit.off)) fit = found;
  }
  const turn = fit?.turn ?? 0;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // The loop stood up, and then with the hand's slant and stretch taken out of it: the
  // cleft and the point are looked for in the heart's own proportions.
  const upright = levelled.points.map((p) => ({
    x: p.x * cos + p.y * sin,
    y: -p.x * sin + p.y * cos,
  }));
  const plain = fit
    ? upright.map((p) => ({ x: (p.x - fit.slant * p.y) / fit.stretch, y: p.y }))
    : upright;
  const cleft = dent(upright);
  const point = foot(plain);
  const width = cleft.width * levelled.size;
  const height = cleft.height * levelled.size;
  const count = outline.length;
  // The heart under each point of the loop: the nearest part of it, looked for about
  // where it lies if both are walked at one pace.
  const ideal = outline.map((_, index) => {
    const own = levelled.points[index];
    let under: Place | undefined;
    let least = Infinity;
    for (let near = -HEART.slips; fit && own && near <= HEART.slips; near++) {
      const t = fit.ideal[(((fit.from + fit.way * index + near) % count) + count) % count];
      const gap = t ? (t.x - own.x) ** 2 + (t.y - own.y) ** 2 : Infinity;
      if (t && gap < least) {
        least = gap;
        under = t;
      }
    }
    return {
      x: levelled.middle.x + (under ?? own ?? { x: 0 }).x * levelled.size,
      y: levelled.middle.y + (under ?? own ?? { y: 0 }).y * levelled.size,
    };
  });
  const off = fit?.off ?? Infinity;
  const lacks =
    loop.length < 16
      ? 'points'
      : width < HEART.smallest || height < HEART.smallest
        ? 'size'
        : off > HEART.off
          ? 'likeness'
          : cleft.depth < HEART.cleft + HEART.deeper * Math.max(0, off - HEART.sure) ||
              cleft.under > HEART.deepest
            ? 'cleft'
            : point.wide > HEART.point || Math.abs(point.lowest - 0.5) > 0.3
              ? 'point'
              : '';
  return {
    heart: lacks === '',
    lacks,
    off,
    lean: turn,
    slant: fit?.slant ?? 0,
    stretch: fit?.stretch ?? 1,
    cleft: cleft.depth,
    foot: point.wide,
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
