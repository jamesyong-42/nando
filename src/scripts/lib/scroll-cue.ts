/** The cue's timings, in milliseconds. */
export const CUE = {
  /** After a page has opened, before the cue first shows. */
  opens: 1600,
  /** After the last scroll, before it shows again: the visitor has stopped for a while. */
  rests: 3000,
  /** Between two looks, while something keeps it from showing. */
  looks: 400,
} as const;

/**
 * Less than this left to scroll counts as the end of the page, in CSS pixels. More than
 * the last row of the footer takes: the cue lies in the middle of the window's foot, and
 * must be gone before the footer's links come up under it.
 */
export const CUE_ROOM = 80;

/**
 * How much of a page is left below the window, in CSS pixels. `runway` is what the page
 * has past its own end for the wash to come up in (wash.css): the footer is the end of
 * the page as the visitor sees it.
 */
export function roomBelow(scrolled: number, viewport: number, height: number, runway = 0): number {
  return Math.max(0, height - runway - viewport - scrolled);
}

/** What the cue should do when its wait is over. */
export type CueTurn = 'show' | 'wait' | 'rest';

/**
 * Whether the cue shows now: only while there is somewhere to scroll to. While
 * something is in its way (the wash, an open dialog, a page nobody is looking at) it
 * looks again shortly; at the end of a page it rests until the next scroll or resize.
 */
export function cueTurn(room: number, blocked: boolean): CueTurn {
  if (room < CUE_ROOM) return 'rest';
  return blocked ? 'wait' : 'show';
}

/** Whether a visitor has turned the cue off (`?cue=off`, or the same kept for the visit). */
export function cueDeclined(query: string | null, kept: string | null): boolean {
  return (query ?? kept) === 'off';
}
