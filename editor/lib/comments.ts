/**
 * What is worked out about a comment's marks without a page: their measures, what a
 * drawing looks like, a line to list a comment by. The shapes are comment-schema.ts's.
 */
import type { Comment, Described, Frame, Mark, Point, Rect } from './comment-schema.ts';

/** The most points a stroke is kept with. */
export const STROKE_POINTS = 240;

const round = (value: number, places = 0) => {
  const by = 10 ** places;
  return Math.round(value * by) / by;
};

/** Whole pixels: finer says nothing about a mark made by hand. */
export const whole = <T extends readonly number[]>(values: T): T =>
  values.map((value) => round(value)) as unknown as T;

export function bounds(points: readonly Point[]): Rect {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return points.length === 0 ? [0, 0, 0, 0] : [left, top, right - left, bottom - top];
}

/** A box from two corners, whichever way it was dragged. */
export function boxBetween(a: Point, b: Point): Rect {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])];
}

/** How far past its head an arrow is followed, in px, and in what steps. */
export const AHEAD = 60;
const AHEAD_STEP = 3;

/**
 * The points an arrow would pass if it went on, nearest first, each with how far past
 * its head it is. People stop an arrow short of what they mean, so as not to draw over
 * it. It is followed no further than it is long: a short stroke says little of its way.
 */
export function ahead(from: Point, to: Point, reach = AHEAD): { at: Point; by: number }[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy);
  if (long < AHEAD_STEP * 2) return [];
  const points: { at: Point; by: number }[] = [];
  for (let by = AHEAD_STEP; by <= Math.min(reach, long); by += AHEAD_STEP) {
    points.push({ at: [to[0] + (dx / long) * by, to[1] + (dy / long) * by], by });
  }
  return points;
}

export function length(points: readonly Point[]): number {
  let sum = 0;
  points.forEach(([x, y], at) => {
    const before = points[at - 1];
    if (before) sum += Math.hypot(x - before[0], y - before[1]);
  });
  return sum;
}

/** How far a point is from the line through two others. */
function off(point: Point, from: Point, to: Point): number {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const span = Math.hypot(dx, dy);
  if (span === 0) return Math.hypot(point[0] - from[0], point[1] - from[1]);
  return Math.abs(dy * point[0] - dx * point[1] + to[0] * from[1] - to[1] * from[0]) / span;
}

/** A stroke with the points left out that its line does not need (Ramer–Douglas–Peucker). */
function thinned(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 3) return [...points];
  let far = 0;
  let farthest = 0;
  points.forEach((point, at) => {
    if (at === 0 || at === points.length - 1) return;
    const distance = off(point, first, last);
    if (distance > far) {
      far = distance;
      farthest = at;
    }
  });
  if (far <= tolerance) return [first, last];
  return [
    ...thinned(points.slice(0, farthest + 1), tolerance).slice(0, -1),
    ...thinned(points.slice(farthest), tolerance),
  ];
}

/** A stroke as it is kept: whole pixels, and no more points than `STROKE_POINTS`. */
export function simplify(points: readonly Point[], most = STROKE_POINTS): Point[] {
  let kept = thinned(points, 0.75);
  for (let tolerance = 1.5; kept.length > most; tolerance *= 1.6) kept = thinned(points, tolerance);
  return kept.map((point) => whole(point));
}

/** What a drawing by hand looks like, in a few words, for the text. */
export function shapeOf(strokes: readonly (readonly Point[])[]): string {
  if (strokes.length !== 1) return `${strokes.length} strokes`;
  const stroke = strokes[0] ?? [];
  const first = stroke[0];
  const last = stroke.at(-1);
  if (!first || !last || stroke.length < 2) return 'a dot';
  const way = length(stroke);
  const gap = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const [, , width, height] = bounds(stroke);
  if (way < 6) return 'a dot';
  // It comes back to where it began, and goes round something on the way.
  if (gap < way * 0.2 && Math.min(width, height) > way * 0.08) return 'a closed loop';
  if (gap > way * 0.92) {
    if (height < width * 0.2) return 'a line across';
    if (width < height * 0.2) return 'a line down';
    return 'a line';
  }
  return way > 3 * (width + height) ? 'a scribble' : 'a curve';
}

/** How much of `inner` lies in `outer`, 0…1. Something without area counts by its middle. */
export function shareIn(inner: Rect, outer: Rect): number {
  const [x, y, w, h] = inner;
  const [ox, oy, ow, oh] = outer;
  if (w <= 0 || h <= 0) {
    const inside =
      x + w / 2 >= ox && x + w / 2 <= ox + ow && y + h / 2 >= oy && y + h / 2 <= oy + oh;
    return inside ? 1 : 0;
  }
  const across = Math.max(0, Math.min(x + w, ox + ow) - Math.max(x, ox));
  const down = Math.max(0, Math.min(y + h, oy + oh) - Math.max(y, oy));
  return (across * down) / (w * h);
}

/** A box of window pixels in the canvas's units. */
export function toUnits(box: Rect, canvas: Frame['canvas']): Rect | undefined {
  if (!canvas || canvas.unit <= 0) return undefined;
  const [x, y, w, h] = box;
  const units: Rect = [
    (x - canvas.left) / canvas.unit,
    (y - canvas.top) / canvas.unit,
    w / canvas.unit,
    h / canvas.unit,
  ];
  return whole(units);
}

/** Where a mark's number stands: on the mark, where it starts. */
export function pinOf(mark: Mark): Point {
  if (mark.kind === 'element') {
    const [x, y, w] = mark.element.box;
    return [x + w, y];
  }
  if (mark.kind === 'note') return mark.at;
  if (mark.kind === 'arrow') return mark.from;
  if (mark.kind === 'box') return [mark.box[0], mark.box[1]];
  return mark.strokes[0]?.[0] ?? [0, 0];
}

const through = (point: Point, change: (point: Point) => Point) => whole(change(point));

/** A mark with every point of it changed: moved, or brought to another window's size. */
export function mapped(mark: Mark, change: (point: Point) => Point): Mark {
  const boxed = ([x, y, w, h]: Rect): Rect => {
    const [left, top] = through([x, y], change);
    const [right, bottom] = through([x + w, y + h], change);
    return [left, top, right - left, bottom - top];
  };
  const element = (described: Described): Described => ({
    ...described,
    box: boxed(described.box),
  });
  // What a mark lies on is said afresh when the comment is saved: only the mark is moved.
  if (mark.kind === 'element') return { ...mark, element: element(mark.element) };
  if (mark.kind === 'note') return { ...mark, at: through(mark.at, change) };
  if (mark.kind === 'arrow') {
    return { ...mark, from: through(mark.from, change), to: through(mark.to, change) };
  }
  if (mark.kind === 'box') return { ...mark, box: boxed(mark.box) };
  return { ...mark, strokes: mark.strokes.map((stroke) => stroke.map((p) => through(p, change))) };
}

/** A mark moved by so many pixels. An element's mark stays on its element. */
export function moved(mark: Mark, dx: number, dy: number): Mark {
  return mark.kind === 'element' ? mark : mapped(mark, ([x, y]) => [x + dx, y + dy]);
}

/**
 * A comment's marks in another window: the page is laid out by its width, so what was
 * said at one width is that many times as far from the page's top-left at another.
 * @param scroll How far that window is scrolled.
 */
export function inWindow(comment: Pick<Comment, 'frame' | 'marks'>, width: number, scroll: number) {
  const by = width / comment.frame.window[0];
  const was = comment.frame.scroll;
  return comment.marks.map((mark) => mapped(mark, ([x, y]) => [x * by, (y + was) * by - scroll]));
}

/** Where a window of another width has to be scrolled to for the frame to show the same. */
export function scrollFor(frame: Frame, width: number): number {
  return Math.round((frame.scroll * width) / frame.window[0]);
}

const KINDS: Record<Mark['kind'], readonly [string, string]> = {
  element: ['a picked element', 'picked elements'],
  note: ['a note', 'notes'],
  arrow: ['an arrow', 'arrows'],
  box: ['a box', 'boxes'],
  pen: ['a drawing', 'drawings'],
};

/** “2 notes, an arrow”. */
export function counted(marks: readonly Mark[]): string {
  const parts: string[] = [];
  for (const kind of Object.keys(KINDS) as Mark['kind'][]) {
    const count = marks.filter((mark) => mark.kind === kind).length;
    if (count === 1) parts.push(KINDS[kind][0]);
    else if (count > 1) parts.push(`${count} ${KINDS[kind][1]}`);
  }
  return parts.join(', ');
}

/** A comment in a line, for a list: what it says first, or what it holds. */
export function summary(marks: readonly Mark[]): string {
  const said = marks.map((mark) => mark.text.trim()).find((text) => text !== '');
  if (said === undefined) return counted(marks) || 'Nothing yet';
  const line = said.replaceAll(/\s+/g, ' ');
  return line.length > 90 ? `${line.slice(0, 88)}…` : line;
}

/** The next comment's number: one past the highest there has been. */
export function nextId(taken: readonly number[]): number {
  return Math.max(0, ...taken) + 1;
}
