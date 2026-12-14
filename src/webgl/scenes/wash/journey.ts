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
  return 1 - (1 - clamp(time)) ** 1.15;
}

/** A wash that covers the window by itself goes this fast on average, in CSS pixels a second… */
const SPILL_RATE = 3200;
/** …but takes at least this long, in seconds, however little is left to cover. */
const SPILL_LEAST = 0.4;

/**
 * How long a wash takes to cover `distance` CSS pixels by itself, in seconds.
 *
 * @param least The least it takes, for a wash that only has to finish what a scroll began.
 */
export function spillTime(distance: number, least = SPILL_LEAST): number {
  return Math.max(least, distance / SPILL_RATE);
}

/**
 * How far ahead of the body a film of the wash runs, 0…1 of its full lead: nothing at
 * either end of the way, so that all of it arrives and all of it leaves.
 */
export function filmSpread(progress: number): number {
  return Math.sin(Math.PI * clamp(progress)) ** 0.6;
}

/**
 * A heading as the wash carries it: moved by `x` and `y` CSS pixels and stretched `wide`
 * and `tall` times, about the top-left corner of its own box.
 */
export interface Fill {
  x: number;
  y: number;
  wide: number;
  tall: number;
}
/** The heading in its own place, as the page sets it. */
export const NO_FILL: Fill = { x: 0, y: 0, wide: 1, tall: 1 };

/**
 * The heading the wash carries fills the window while the wash covers it: its lettering
 * is stretched until it reaches from side to side and from top to bottom, less a margin
 * (a share of the window's width, as the page keeps at its sides).
 *
 * The lettering does not reach the edges of its box: a line's box holds this much of an
 * em above its capitals and below their feet, in the heading's font at its line height
 * (case-study.css). The script that places the copy on a page that opens covered works
 * all of this out the same way (Site.astro): change the two together.
 */
export const FILL = { margin: 0.023, above: 0.116, below: 0.132 } as const;

/** A heading's box in its own place, in the window: as it lies before any turn. */
export interface HeadingBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * A phone's heading is turned a quarter clockwise about the middle of its box. Seen
 * from the heading, as it lies unturned, it is the window that is turned the other way:
 * this is that window, in the coordinates the heading is measured in. Its first line is
 * at the window's right, and its lettering runs down the window.
 */
export function turnedWindow(box: HeadingBox, width: number, height: number) {
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  return { x: x - y, y: x + y - width, width: height, height: width };
}

/**
 * How a heading fills a window of `width` by `height`. It is never made smaller than
 * it is.
 *
 * @param box The heading's box in its own place, in the window.
 * @param from Where its longest line of lettering starts, and…
 * @param to …where it ends, in the window.
 * @param size Its font size, in CSS pixels.
 * @param turned The heading is turned a quarter (a phone's): box and lines are given
 *   as they lie unturned, and the fill is worked out in the window as it sees it.
 */
export function titleFill(
  width: number,
  height: number,
  box: HeadingBox,
  from: number,
  to: number,
  size: number,
  turned = false,
): Fill {
  const margin = Math.round(FILL.margin * width);
  const room = turned ? turnedWindow(box, width, height) : { x: 0, y: 0, width, height };
  const top = box.top + FILL.above * size;
  const letters = box.height - (FILL.above + FILL.below) * size;
  if (!(to > from) || !(letters > 0)) return NO_FILL;
  const wide = Math.max(1, (room.width - 2 * margin) / (to - from));
  const tall = Math.max(1, (room.height - 2 * margin) / letters);
  return {
    x: room.x + margin - box.left - (from - box.left) * wide,
    y: room.y + margin - box.top - (top - box.top) * tall,
    wide,
    tall,
  };
}

/**
 * From where to where a carried heading's box reaches down the window: what the
 * wash's edge has to pass on its way up.
 */
export function carriedSpan(box: HeadingBox, fill: Fill, turned = false) {
  if (!turned) {
    const top = box.top + fill.y;
    return { top, foot: top + box.height * fill.tall };
  }
  // Turned, the box's length runs down the window.
  const top = box.top + box.height / 2 - box.width / 2 + fill.x;
  return { top, foot: top + box.width * fill.wide };
}

/**
 * Where the canvas puts lettering it read in its own place, for it to lie as the page
 * lays the carried heading out: stretched about the corner of its box and moved, and
 * for a turned heading then turned about the box's middle (wash.css does the same).
 *
 * @param box The heading's box where it was read, unturned, from the canvas's corner.
 */
export function drawnAt(box: HeadingBox, now: Fill, turned = false) {
  if (!turned) {
    return { x: box.left * (1 - now.wide) + now.x, y: box.top * (1 - now.tall) + now.y };
  }
  const across = now.x - box.width / 2 - now.wide * box.left;
  const down = now.y - box.height / 2 - now.tall * box.top;
  return { x: box.left + box.width / 2 - down, y: box.top + box.height / 2 + across };
}

/**
 * The heading with this share of its way home still to go: 1 fills the window, 0 is its
 * own place. Moves are in whole device pixels, as the page paints its own heading.
 *
 * @param ratio Device pixels per CSS pixel.
 */
export function filled(fill: Fill, left: number, ratio = 1): Fill {
  const share = clamp(left);
  const whole = (pixels: number) => Math.round(pixels * ratio) / ratio;
  const stretch = (most: number) => Math.round((1 + (most - 1) * share) * 1e5) / 1e5;
  return {
    x: whole(fill.x * share) + 0,
    y: whole(fill.y * share) + 0,
    wide: stretch(fill.wide),
    tall: stretch(fill.tall),
  };
}

/**
 * A sweep sets out from well outside the window (see `Leads`): this share of its way
 * shows nothing yet, and is got through in this share of its time.
 */
const SWEEP_UNSEEN = { way: 0.14, time: 0.08 };
/** What shows is up to speed after about this share of the time… */
const SWEEP_START = 0.06;
/** …then slows, by this power, but for this share of the way goes evenly: its end is out of sight too. */
const SWEEP_SLOWS = 2;
const SWEEP_EVEN = 0.3;

/**
 * The wash's leaving, as ink: in the window almost at once, quickest early on and ever
 * slower, as ink runs out. The page waits covered until it shows, so it must not creep
 * up to the window: the share of the way after a share of the time.
 */
export function sweep(time: number): number {
  const t = clamp(time);
  const unseen = 1 - (1 - Math.min(1, t / SWEEP_UNSEEN.time)) ** 2;
  const under = ((1 + SWEEP_START) * t * t) / (t + SWEEP_START);
  const seen = SWEEP_EVEN * under + (1 - SWEEP_EVEN) * (1 - (1 - under) ** SWEEP_SLOWS);
  return SWEEP_UNSEEN.way * unseen + (1 - SWEEP_UNSEEN.way) * seen;
}

/** The edge goes at least this many times as far as the heading it carries. */
const CARRY_ROOM = 2;
/** The heading is taken up quickly and set down slowly: how much earlier than evenly. */
const CARRY_EARLY = 1.3;

/**
 * The wash takes the heading with it as it leaves. The heading, which filled the window,
 * starts for its own place as the edge comes up to its foot, and is there once the edge
 * is past where its top belongs: between those two places on the edge's way.
 *
 * The edge has to go at least `CARRY_ROOM` times as far as the heading does. Then the
 * heading never goes faster than the edge, and the edge passes through its letters once,
 * from the bottom up.
 *
 * @param foot Where the heading's foot is on the wash's way while it waits, and…
 * @param top …where its top is in its own place.
 * @param drop How far the heading's foot has to go.
 * @param reach The wash lets the page show this far ahead of its edge…
 * @param tail …and its last is gone this far behind it.
 * @param end The edge goes no further than this: the heading is home by then at the latest.
 */
export function carryWay(
  foot: number,
  top: number,
  drop: number,
  reach: number,
  tail: number,
  end = Infinity,
): { from: number; to: number } {
  const from = foot - reach;
  return { from, to: Math.min(end, Math.max(top + tail, from + CARRY_ROOM * drop)) };
}
/**
 * How much of its way up the heading has been carried (0…1) when the edge has come
 * `travel` along its own: taken up as the edge gets to it, set down gently behind it.
 */
export function carriedBy(travel: number, way: { from: number; to: number }): number {
  const u = clamp((travel - way.from) / (way.to - way.from));
  const early = 1 - (1 - u) ** CARRY_EARLY;
  return early * early * (3 - 2 * early);
}

/** The runway has to be seen from above this share before it can open the next page. */
const ARM_BELOW = 0.6;
/**
 * The next page opens from this share of the runway on. Not only at its very end: a
 * scroll runs out slowly, and its last pixels would be waited for under a wash that
 * already hides the window.
 */
const GO_FROM = 0.9;

/**
 * Decides when scrolling down the runway opens the next page. Only a visitor who
 * scrolled there does: a page that opens at its end (the browser restored the scroll
 * position, as after Back) must not send them straight on again.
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
   * Takes the runway's progress and whether the wash is ready for the page to change:
   * it covers the whole window, or can go on to by itself.
   *
   * - `back`: the page opened part-way down its runway; scroll back to its start.
   * - `go`: open the next page. Said once.
   */
  update(progress: number, ready: boolean): 'wait' | 'back' | 'go' {
    if (this.left) return 'wait';
    if (!this.armed) {
      if (progress >= ARM_BELOW) return 'back';
      this.armed = true;
    }
    if (progress >= GO_FROM && ready) {
      this.left = true;
      return 'go';
    }
    return 'wait';
  }
}
