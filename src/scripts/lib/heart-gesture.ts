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
  /** How many of the hearts have their lay on a loop mended, and how often. */
  mended: 2,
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
export function extend(path: Point[], point: Point): boolean {
  const last = path.at(-1);
  if (last && Math.hypot(point.x - last.x, point.y - last.y) < HEART.every) return false;
  path.push(point);
  let old = 0;
  while (old < path.length - 1 && point.time - (path[old]?.time ?? 0) > HEART.remembers) old++;
  if (old > 0) path.splice(0, old);
  return true;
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

/** An outline as two rows of numbers: the fitting goes over them many thousand times. */
interface Rows {
  x: Float64Array;
  y: Float64Array;
}

function rows(points: readonly Place[]): Rows {
  return {
    x: Float64Array.from(points, (point) => point.x),
    y: Float64Array.from(points, (point) => point.y),
  };
}

interface Heart extends Rows {
  /** The sums of xx, xy and yy over the points a loop is first laid on (every fourth). */
  spread: [number, number, number];
}

let hearts: Heart[] | undefined;
/** The hearts a loop is laid over, each at `HEART.samples` points. */
function templates(): Heart[] {
  hearts ??= [classic(), drawn(2.4), drawn(3.2), drawn(2.6, 0.7, 1.3), drawn(2.6, 1.3, 0.7)].map(
    (outline) => {
      const { x, y } = rows(level(resample(outline, HEART.samples)).points);
      const spread: [number, number, number] = [0, 0, 0];
      for (let index = 0; index < x.length; index += 4) {
        const px = x[index] ?? 0;
        const py = y[index] ?? 0;
        spread[0] += px * px;
        spread[1] += px * py;
        spread[2] += py * py;
      }
      return { x, y, spread };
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
function laid(heart: Rows, by: Lay): Rows {
  const cos = Math.cos(by.turn);
  const sin = Math.sin(by.turn);
  const count = heart.x.length;
  const out = { x: new Float64Array(count), y: new Float64Array(count) };
  for (let index = 0; index < count; index++) {
    const hx = heart.x[index] ?? 0;
    const hy = heart.y[index] ?? 0;
    const x = by.size * (by.stretch * hx + by.slant * hy);
    const y = by.size * hy;
    out.x[index] = x * cos - y * sin;
    out.y[index] = x * sin + y * cos;
  }
  return out;
}

interface Rough {
  lay: Lay;
  /** The loop's point 0 lies on the heart's point `from`; `way` is 1 or -1 round it. */
  from: number;
  way: number;
}

/**
 * Lays a heart over a levelled loop point for point: from every fourth starting point and
 * both ways round, as `lay` puts it, and keeps the best. Rough, and quick: a hand slants
 * and stretches a heart, so the points do not stay opposite each other.
 */
function rough(loop: Rows, heart: Heart): Rough | undefined {
  const count = loop.x.length;
  let best: Rough | undefined;
  const m: [number, number, number, number] = [0, 0, 0, 0];
  for (const way of [1, -1]) {
    for (let from = 0; from < count; from += 4) {
      m[0] = m[1] = m[2] = m[3] = 0;
      let other = from;
      for (let index = 0; index < count; index += 4) {
        const px = loop.x[index] ?? 0;
        const py = loop.y[index] ?? 0;
        const tx = heart.x[other] ?? 0;
        const ty = heart.y[other] ?? 0;
        m[0] += px * tx;
        m[1] += px * ty;
        m[2] += py * tx;
        m[3] += py * ty;
        other += 4 * way;
        if (other >= count) other -= count;
        else if (other < 0) other += count;
      }
      const found = lay(m, heart.spread);
      if (found && (!best || found.holds > best.lay.holds)) best = { lay: found, from, way };
    }
  }
  return best;
}

interface Fit extends Lay {
  from: number;
  way: number;
  /** How far the loop lies from the heart so laid: see `HEART.off`. */
  off: number;
  /** The heart as laid, about the loop's middle, where the loop's points lie 1 from it. */
  ideal: Rows;
}

/**
 * Mends a rough lay a few times from the points of the loop and the heart that lie
 * nearest each other. What is left between the two in the end is `off`.
 */
function mend(loop: Rows, heart: Heart, start: Rough): Fit {
  const count = loop.x.length;
  let now = { lay: start.lay, ideal: laid(heart, start.lay) };
  let kept = now;
  let off = Infinity;
  for (let round = 0; ; round++) {
    const m: [number, number, number, number] = [0, 0, 0, 0];
    const s: [number, number, number] = [0, 0, 0];
    let sum = 0;
    // Every other point of the one with the nearest of the other's, both ways about:
    // `a` is looked up in `b`, and each pair is counted as (loop, heart).
    for (const [a, b, loops] of [
      [loop, now.ideal, true],
      [now.ideal, loop, false],
    ] as const) {
      for (let index = 0; index < count; index += 2) {
        const ax = a.x[index] ?? 0;
        const ay = a.y[index] ?? 0;
        let gap = Infinity;
        let at = 0;
        for (let other = 0; other < count; other++) {
          const dx = ax - (b.x[other] ?? 0);
          const dy = ay - (b.y[other] ?? 0);
          const far = dx * dx + dy * dy;
          if (far < gap) {
            gap = far;
            at = other;
          }
        }
        const p = loops ? index : at;
        const t = loops ? at : index;
        const px = loop.x[p] ?? 0;
        const py = loop.y[p] ?? 0;
        const tx = heart.x[t] ?? 0;
        const ty = heart.y[t] ?? 0;
        m[0] += px * tx;
        m[1] += px * ty;
        m[2] += py * tx;
        m[3] += py * ty;
        s[0] += tx * tx;
        s[1] += tx * ty;
        s[2] += ty * ty;
        sum += Math.sqrt(gap);
      }
    }
    const apart = sum / count;
    // A mend that leaves the two further apart is not kept.
    if (apart >= off) break;
    off = apart;
    kept = now;
    const mended = round < HEART.mends ? lay(m, s) : undefined;
    if (!mended) break;
    now = { lay: mended, ideal: laid(heart, mended) };
  }
  return { ...kept.lay, from: start.from, way: start.way, off, ideal: kept.ideal };
}

/**
 * Lays the hearts over a levelled loop, roughly, and mends the lay of the few that fit
 * best: the nearest of those is the heart the loop is most like.
 */
function align(loop: Rows): Fit | undefined {
  const tried = templates()
    .map((heart) => ({ heart, start: rough(loop, heart) }))
    .sort((a, b) => (b.start?.lay.holds ?? 0) - (a.start?.lay.holds ?? 0));
  let fit: Fit | undefined;
  for (const { heart, start } of tried.slice(0, HEART.mended)) {
    const found = start && mend(loop, heart, start);
    if (found && (!fit || found.off < fit.off)) fit = found;
  }
  return fit;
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

/** The box of an outline. */
function boxOf(points: readonly Place[]) {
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
  return { left, top, width: right - left || 1, height: bottom - top || 1 };
}

/**
 * The cleft of an outline: its deepest dent, which is as far as any of its points lies
 * inside its hull. `depth` is against the hull's size (the root of its area), and `at`
 * is the point. However the outline is turned, the depth is the same.
 */
function dent(points: readonly Place[]): { depth: number; at: Place } {
  const round = hull(points);
  let area = 0;
  let depth = 0;
  let at: Place = { x: 0, y: 0 };
  round.forEach((a, index) => {
    const b = round[(index + 1) % round.length];
    if (b) area += (a.x * b.y - b.x * a.y) / 2;
  });
  for (const point of points) {
    let inside = Infinity;
    for (let index = 0; index < round.length && inside > depth; index++) {
      const a = round[index];
      const b = round[(index + 1) % round.length];
      if (!a || !b) continue;
      const x = b.x - a.x;
      const y = b.y - a.y;
      const along = Math.max(
        0,
        Math.min(1, ((point.x - a.x) * x + (point.y - a.y) * y) / (x * x + y * y || 1)),
      );
      inside = Math.min(inside, Math.hypot(point.x - a.x - along * x, point.y - a.y - along * y));
    }
    if (Number.isFinite(inside) && inside > depth) {
      depth = inside;
      at = point;
    }
  }
  return { depth: depth / Math.sqrt(Math.abs(area) || 1), at };
}

/**
 * The foot of an upright outline: how wide its lowest sixth is, and where across its
 * very lowest point lies, both as shares of the width.
 */
function foot(points: readonly Place[]) {
  const { left, top, width, height } = boxOf(points);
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

/**
 * Judges one loop of a path: the points from `start` to the end. A loop without a cleft
 * is no heart whatever else it is, and most loops a pen makes have none: such a loop is
 * not laid over the hearts at all, unless `thorough` asks for every measure.
 */
export function judge(path: readonly Point[], start = 0, thorough = false): Verdict {
  const loop = path.slice(start);
  const first = loop[0];
  const last = loop.at(-1);
  const outline = resample(loop, HEART.samples);
  const levelled = level(outline);
  const cleft = dent(levelled.points);
  const hollow = cleft.depth >= HEART.cleft;
  const fit = loop.length >= 16 && (hollow || thorough) ? align(rows(levelled.points)) : undefined;
  const turn = fit?.turn ?? 0;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  // The loop stood up, and then with the hand's slant and stretch taken out of it: the
  // point is looked for in the heart's own proportions.
  const upright = levelled.points.map((p) => ({
    x: p.x * cos + p.y * sin,
    y: -p.x * sin + p.y * cos,
  }));
  const box = boxOf(upright);
  const width = box.width * levelled.size;
  const height = box.height * levelled.size;
  /** How far below the top the cleft reaches, as a share of the height. */
  const under = (-cleft.at.x * sin + cleft.at.y * cos - box.top) / box.height;
  const point = fit
    ? foot(upright.map((p) => ({ x: (p.x - fit.slant * p.y) / fit.stretch, y: p.y })))
    : { wide: 1, lowest: 0.5 };
  const count = outline.length;
  // The heart under each point of the loop: the nearest part of it, looked for about
  // where it lies if both are walked at one pace.
  const ideal = outline.map((place, index) => {
    const own = levelled.points[index];
    let below: Place | undefined;
    let least = Infinity;
    for (let near = -HEART.slips; fit && own && near <= HEART.slips; near++) {
      const at = (((fit.from + fit.way * index + near) % count) + count) % count;
      const t = { x: fit.ideal.x[at] ?? 0, y: fit.ideal.y[at] ?? 0 };
      const gap = (t.x - own.x) ** 2 + (t.y - own.y) ** 2;
      if (gap < least) {
        least = gap;
        below = t;
      }
    }
    return below
      ? {
          x: levelled.middle.x + below.x * levelled.size,
          y: levelled.middle.y + below.y * levelled.size,
        }
      : place;
  });
  const off = fit?.off ?? Infinity;
  const lacks =
    loop.length < 16
      ? 'points'
      : width < HEART.smallest || height < HEART.smallest
        ? 'size'
        : !hollow
          ? 'cleft'
          : off > HEART.off
            ? 'likeness'
            : cleft.depth < HEART.cleft + HEART.deeper * Math.max(0, off - HEART.sure) ||
                under > HEART.deepest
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
export function readHeart(path: readonly Point[], thorough = false): Verdict | undefined {
  let best: Verdict | undefined;
  for (const start of closing(path)) {
    const verdict = judge(path, start, thorough);
    if (verdict.heart && (!best?.heart || verdict.off < best.off)) best = verdict;
    else if (!best?.heart && (!best || verdict.off < best.off)) best = verdict;
  }
  return best;
}
