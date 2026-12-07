/**
 * When text arrives. Each line starts once it has scrolled far enough into view, then
 * arrives in its own time, from its left end to its right. Lines that come into view
 * together start one after another. Pure, so it can be tested.
 */

/** How long one letter takes to arrive, in seconds. */
export const DURATION = 0.85;
/** A letter at the right edge of the text starts this long after one at the left. */
export const ACROSS = 0.45;
/** Lines that come into view together start this long after one another. */
export const LINE_GAP = 0.09;
/** A line starts when its baseline is above this share of the window's height. */
export const TRIGGER = 0.9;

/** The start time of a line that is already there, and of one that has yet to start. */
export const SEEN = -1e6;
export const WAITING = 1e6;

/**
 * Starts the waiting lines that have come into view.
 *
 * @param starts Each line's start time, changed in place.
 * @param baselines Each line's baseline, in CSS pixels from the top of the window.
 * @param height The window's height.
 * @param now The time, in seconds.
 * @param last The latest start given so far, to anything on the page.
 * @returns The latest start now; greater than `last` if a line started.
 */
export function startLines(
  starts: number[],
  baselines: readonly number[],
  height: number,
  now: number,
  last: number,
): number {
  let latest = last;
  for (const [index, baseline] of baselines.entries()) {
    if (starts[index] !== WAITING) continue;
    if (baseline < 0) {
      // Scrolled past above the window without being seen: it need not arrive.
      starts[index] = SEEN;
    } else if (baseline < height * TRIGGER) {
      latest = Math.max(now, latest + LINE_GAP);
      starts[index] = latest;
    }
  }
  return latest;
}

/**
 * When the letter at `x` starts, on a line that starts at `lineStart`, in text that
 * reaches from `left` to `right`.
 */
export function letterStart(lineStart: number, x: number, left: number, right: number): number {
  if (lineStart === SEEN || lineStart === WAITING) return lineStart;
  const share = right > left ? Math.min(1, Math.max(0, (x - left) / (right - left))) : 0;
  return lineStart + share * ACROSS;
}

/** How far a letter that started at `start` has arrived, 0…1. */
export function progress(start: number, now: number): number {
  return Math.min(1, Math.max(0, (now - start) / DURATION));
}

/** Whether every letter of these lines has arrived. */
export function allArrived(starts: readonly number[], now: number): boolean {
  return starts.every((start) => now >= start + ACROSS + DURATION);
}
