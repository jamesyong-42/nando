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

/**
 * The heading the wash carries waits half-way down the window: this far below its own
 * place on the page, in whole CSS pixels. A heading that already reaches below the
 * middle stays where it is.
 *
 * @param top Where the heading's box starts in the window, and how tall it is.
 */
export function titleDrop(windowHeight: number, top: number, height: number): number {
  return Math.max(0, Math.round(windowHeight / 2 - (top + height / 2)));
}

/**
 * The share of its time after which an edge has come `travel` along its way: the
 * reverse of `edgeTravel`, for an edge that goes at `pace` (`glide`, `amble`).
 */
export function reachedAt(
  travel: number,
  span: number,
  leads: Leads,
  pace: (time: number) => number,
): number {
  const share = (travel + leads.in) / (span + leads.in + leads.out);
  if (share <= 0) return 0;
  if (share >= 1) return 1;
  let from = 0;
  let to = 1;
  for (let step = 0; step < 24; step++) {
    const middle = (from + to) / 2;
    if (pace(middle) < share) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

/**
 * The heading is brought up to its own place while the wash leaves: in this share of
 * the leaving at most, and at least…
 */
const RISE_MOST = 0.5;
const RISE_LEAST = 0.2;

/**
 * The share of the leaving in which the heading is brought up, given the share at which
 * the wash's edge gets to the heading's place. The heading has to be there first:
 * behind the edge the page's own heading shows, and the two must be one.
 */
export function riseWithin(edgeArrives: number): number {
  return Math.min(RISE_MOST, Math.max(RISE_LEAST, edgeArrives));
}

/**
 * How much of its way up the heading has made (0…1) after a share of the leaving: slow
 * away and slow home.
 *
 * @param within The share of the leaving it has for that (see `riseWithin`).
 */
export function rise(gone: number, within: number): number {
  const t = clamp(gone / within);
  return t * t * (3 - 2 * t);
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
