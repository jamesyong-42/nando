/**
 * The wash's way across the window, as numbers: how far the page has scrolled into the
 * runway below its footer, how far that brings the edge, and when the next page may be
 * opened. Pure, so it can be tested without a browser.
 *
 * Distances along the wash's way ("travel") are CSS pixels from where it comes in: for
 * the tide, from the bottom of the window upwards.
 */

/** How far outside the window the edge starts and ends, in CSS pixels. */
export interface Leads {
  /** It starts this far short of the window, out of sight… */
  in: number;
  /** …and ends this far past the other side: room for what trails behind it to clear the window. */
  out: number;
}
/** The leads of a wash with a plain edge: room for the waves on it. */
export const PLAIN_LEADS: Leads = { in: 30, out: 150 };
/** How long the wash takes to leave the next page, in seconds. */
export const LEAVE = 1.05;
/** How long it takes to fall back when the visitor returns to a page it covered. */
export const RECEDE = 0.7;

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/**
 * How far the page has scrolled through its runway, 0…1.
 *
 * @param scroll The page's scroll position.
 * @param end The furthest it can scroll.
 * @param runway The height of the runway, which is the last thing on the page.
 */
export function runwayProgress(scroll: number, end: number, runway: number): number {
  if (runway <= 0) return 0;
  // Scroll positions are whole or half pixels: the last one counts as the end.
  if (scroll >= end - 1) return 1;
  return clamp((scroll - (end - runway)) / runway);
}

/** Where the edge is after `progress` (0…1) of its way across a window `span` deep. */
export function edgeTravel(progress: number, span: number, leads: Leads = PLAIN_LEADS): number {
  return -leads.in + clamp(progress) * (span + leads.in + leads.out);
}

/** Slow away, fast across, slow home: the share of the way after a share of the time. */
export function glide(time: number): number {
  const t = clamp(time);
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Evenly across, with a gentle start and end: for a wash that should be seen passing. */
export function amble(time: number): number {
  const t = clamp(time);
  return t * t * (3 - 2 * t);
}

/**
 * Fast away and ever slower, as a drop spreads: the share of the way after a share of
 * the time.
 */
export function spill(time: number): number {
  return 1 - (1 - clamp(time)) ** 1.3;
}

/** A wash that covers the window by itself goes this fast on average, in CSS pixels a second… */
const SPILL_RATE = 1400;
/** …but takes at least this long, in seconds, however little is left to cover. */
const SPILL_LEAST = 0.45;

/** How long a wash takes to cover `distance` CSS pixels by itself, in seconds. */
export function spillTime(distance: number): number {
  return Math.max(SPILL_LEAST, distance / SPILL_RATE);
}

/**
 * How far ahead of the body a film of the wash runs, 0…1 of its full lead: nothing at
 * either end of the way, so that all of it arrives and all of it leaves.
 */
export function filmSpread(progress: number): number {
  return Math.sin(Math.PI * clamp(progress)) ** 0.6;
}

/** The runway has to be seen from above this share before it can open the next page. */
const ARM_BELOW = 0.6;

/**
 * Decides when scrolling to the end of the runway opens the next page. Only a visitor
 * who scrolled there does: a page that opens at its end (the browser restored the
 * scroll position, as after Back) must not send them straight on again.
 */
export class Departure {
  private armed = false;
  private left = false;

  /** Starts over: on a page that is shown again. */
  reset() {
    this.armed = false;
    this.left = false;
  }

  /**
   * Takes the runway's progress and whether the wash covers the whole window.
   *
   * - `back`: the page opened part-way down its runway; scroll back to its start.
   * - `go`: open the next page. Said once.
   */
  update(progress: number, covered: boolean): 'wait' | 'back' | 'go' {
    if (this.left) return 'wait';
    if (!this.armed) {
      if (progress >= ARM_BELOW) return 'back';
      this.armed = true;
    }
    if (progress >= 1 && covered) {
      this.left = true;
      return 'go';
    }
    return 'wait';
  }
}
