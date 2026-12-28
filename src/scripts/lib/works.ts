/**
 * The sums behind the side works' endless column (src/scripts/works.ts). Without side
 * effects, and tested.
 */

/** A value brought into the turn of `length` about zero: −length/2 up to length/2. */
export function around(value: number, length: number): number {
  return value - length * Math.floor(value / length + 0.5);
}

/**
 * Whether the column can go round: at the place where its end meets its start again, no
 * work may still show, or be about to, that also has to show at the other end.
 *
 * @param length The column's own height, with the space after the last work.
 * @param tallest The tallest work's height.
 */
export function goesRound(length: number, windowHeight: number, tallest: number): boolean {
  return length >= windowHeight * 1.25 + tallest;
}

/**
 * How far a work is moved from where it stands in the column, in CSS pixels, so that it
 * is seen where the scroll has brought it.
 *
 * @param middle Its middle in the column, from the column's top.
 * @param scroll How far the page is scrolled past the column's top.
 * @param speed How much further than the page it goes (`WorkPlace.speed`).
 * @param length The column's height, if it goes round: its box then stays in the window.
 */
export function shiftOf(
  middle: number,
  scroll: number,
  windowHeight: number,
  speed: number,
  length?: number,
): number {
  const away = middle - scroll - windowHeight / 2;
  if (length === undefined) return away * speed;
  return around(away, length) * (1 + speed) + windowHeight / 2 - middle;
}

/** How many times round the page is long: far more than anyone scrolls at a stretch. */
export const TURNS = 40;
/**
 * Where a page that goes round is taken back to once it rests near its end: the same
 * picture, whole turns before. Undefined while it is far from it.
 */
export function takenBack(scroll: number, length: number): number | undefined {
  const turn = Math.floor(scroll / length);
  return turn < TURNS - 6 ? undefined : scroll - (turn - 1) * length;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The largest box of a picture's proportions inside another, at its left, half-way down. */
export function within(room: Box, ratio: number): Box {
  const width = Math.min(room.width, room.height * ratio);
  const height = width / ratio;
  return { left: room.left, top: room.top + (room.height - height) / 2, width, height };
}
