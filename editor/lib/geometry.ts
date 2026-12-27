/**
 * The sums of moving and sizing a box on a page's canvas. All in canvas units
 * (1024 across on desktop, 320 on a phone canvas; see src/lib/layout.ts).
 */

/** `[left, top, width, height]`. */
export type Box = readonly [number, number, number, number];

export type Handle = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

/** The smallest a box may be made, in units. */
export const SMALLEST = 8;

const tidy = (value: number) => Math.round(value * 10) / 10;

export function round(box: Box): Box {
  return [tidy(box[0]), tidy(box[1]), tidy(box[2]), tidy(box[3])];
}

export function move(box: Box, dx: number, dy: number): Box {
  return [box[0] + dx, box[1] + dy, box[2], box[3]];
}

/**
 * The box after one of its eight handles has been dragged by `dx`, `dy`.
 * - `locked`: the box keeps its proportions (a picture's corner).
 * - `width`: only its width changes (running text, whose height is its lines').
 */
export function resize(
  box: Box,
  handle: Handle,
  dx: number,
  dy: number,
  mode: 'free' | 'locked' | 'width' = 'free',
): Box {
  const [x, y, w, h] = box;
  const west = handle.includes('w');
  const east = handle.includes('e');
  const north = handle.includes('n');
  const south = handle.includes('s');

  let width = w + (east ? dx : west ? -dx : 0);
  let height = h + (south ? dy : north ? -dy : 0);
  if (mode === 'width') height = h;
  if (mode === 'locked') {
    const ratio = w / h;
    // A corner follows whichever way it was pulled further; a side takes the other along.
    const byWidth = (east || west) && (!(north || south) || Math.abs(dx) >= Math.abs(dy) * ratio);
    if (byWidth) height = width / ratio;
    else width = height * ratio;
  }
  if (width < SMALLEST) {
    if (mode === 'locked') height = (height * SMALLEST) / width;
    width = SMALLEST;
  }
  if (height < SMALLEST && mode !== 'width') {
    if (mode === 'locked') width = (width * SMALLEST) / height;
    height = SMALLEST;
  }
  // The side opposite the handle stays where it is; a locked side grows about its middle.
  let left = west ? x + w - width : x;
  let top = north ? y + h - height : y;
  if (mode === 'locked') {
    if (!east && !west) left = x + (w - width) / 2;
    if (!north && !south) top = y + (h - height) / 2;
  }
  return [left, top, width, height];
}

/** A line the moving box has been brought onto: where it is, and between what it is drawn. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

export interface Snapped {
  box: Box;
  guides: Guide[];
}

/** The three lines of a box along one axis: start, middle, end. */
function lines(box: Box, axis: 'x' | 'y'): [number, number, number] {
  const start = axis === 'x' ? box[0] : box[1];
  const size = axis === 'x' ? box[2] : box[3];
  return [start, start + size / 2, start + size];
}

interface Target {
  at: number;
  /** The extent of what the line belongs to, across the other axis. */
  from: number;
  to: number;
}

function targets(others: readonly Box[], axis: 'x' | 'y', page: Box): Target[] {
  const across = axis === 'x' ? 'y' : 'x';
  const list: Target[] = [];
  for (const box of [page, ...others]) {
    const [from, , to] = lines(box, across);
    for (const at of lines(box, axis)) list.push({ at, from, to });
  }
  return list;
}

/**
 * Brings a box that is being moved (`which` lines: all three) or sized (the dragged
 * side's line only) onto the nearest line of the page or of another box, if one is
 * within `reach`.
 */
function nearest(
  mine: readonly number[],
  theirs: readonly Target[],
  reach: number,
): { by: number; target: Target } | undefined {
  let best: { by: number; target: Target } | undefined;
  for (const line of mine) {
    for (const target of theirs) {
      const by = target.at - line;
      if (Math.abs(by) <= reach && (!best || Math.abs(by) < Math.abs(best.by))) {
        best = { by, target };
      }
    }
  }
  return best;
}

function guide(axis: 'x' | 'y', box: Box, target: Target): Guide {
  const [from, , to] = lines(box, axis === 'x' ? 'y' : 'x');
  return { axis, at: target.at, from: Math.min(from, target.from), to: Math.max(to, target.to) };
}

/** A moved box, brought onto the lines of the page and of the other boxes. */
export function snapMove(box: Box, others: readonly Box[], page: Box, reach: number): Snapped {
  let [x, y] = box;
  const found: { axis: 'x' | 'y'; target: Target }[] = [];
  const across = nearest(lines(box, 'x'), targets(others, 'x', page), reach);
  if (across) {
    x += across.by;
    found.push({ axis: 'x', target: across.target });
  }
  const down = nearest(lines(box, 'y'), targets(others, 'y', page), reach);
  if (down) {
    y += down.by;
    found.push({ axis: 'y', target: down.target });
  }
  const snapped: Box = [x, y, box[2], box[3]];
  return { box: snapped, guides: found.map(({ axis, target }) => guide(axis, snapped, target)) };
}

/** A sized box: the sides its handle moves are brought onto lines. Not for locked boxes. */
export function snapResize(
  box: Box,
  handle: Handle,
  others: readonly Box[],
  page: Box,
  reach: number,
): Snapped {
  let [x, y, w, h] = box;
  const found: { axis: 'x' | 'y'; target: Target }[] = [];
  const side = (axis: 'x' | 'y', start: boolean) => {
    const line = axis === 'x' ? (start ? x : x + w) : start ? y : y + h;
    const hit = nearest([line], targets(others, axis, page), reach);
    if (!hit) return;
    if (axis === 'x') {
      if (start) {
        x += hit.by;
        w -= hit.by;
      } else w += hit.by;
    } else if (start) {
      y += hit.by;
      h -= hit.by;
    } else h += hit.by;
    found.push({ axis, target: hit.target });
  };
  if (handle.includes('w')) side('x', true);
  if (handle.includes('e')) side('x', false);
  if (handle.includes('n')) side('y', true);
  if (handle.includes('s')) side('y', false);
  if (w < SMALLEST || h < SMALLEST) return { box, guides: [] };
  const snapped: Box = [x, y, w, h];
  return { box: snapped, guides: found.map(({ axis, target }) => guide(axis, snapped, target)) };
}

/** Whether two boxes have any ground in common. */
export function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
}

/** Whether a point lies in a box. */
export function holds(box: Box, x: number, y: number): boolean {
  return x >= box[0] && x <= box[0] + box[2] && y >= box[1] && y <= box[1] + box[3];
}
