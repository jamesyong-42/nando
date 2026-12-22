/**
 * How the opening spread leaves as the page scrolls on, measured on the original site:
 * each thing goes on the same curve, over its own stretch of the scroll, in units of the
 * 1024-unit canvas. The lettering goes first, and the signature that lies on it goes
 * with it; then the statement. (The original grew its signature through the window, over
 * 120 units, and its word "Scroll" went more slowly, over 128 units from the 25th; the
 * site's own cue has taken that word's place.) Pure, so it can be tested.
 */

/** A stretch of the scroll, in canvas units from the top of the page. */
interface Stretch {
  from: number;
  over: number;
}

export const LEAVING = {
  type: { from: 0, over: 50 },
  copy: { from: 25, over: 50 },
} as const satisfies Record<string, Stretch>;

/**
 * How the menu at the top of the window comes in, where it stands, as the spread's words
 * leave: the next in their line, a half stretch after the statement. Where the words are
 * not held but scroll away with the page, it waits for the statement's foot to have gone
 * past it: 433 units down the desktop's canvas, 876 down a phone's (of 320), less what
 * the statement is lifted there. The site's own; the original's menu scrolled in.
 */
export const MENU = {
  held: { from: 50, over: 50 },
  loose: { from: 433, over: 50 },
  phone: { from: 850, over: 50 },
} as const satisfies Record<string, Stretch>;

/** How far the menu has come in, 0…1. `unit`: CSS pixels per unit of the canvas shown. */
export const menuShown = (scrolled: number, unit: number, way: keyof typeof MENU): number =>
  unit > 0 ? easeInOut(along(MENU[way], scrolled / unit)) : 0;

/** Slow, fast, slow: 0…1 for 0…1. */
export function easeInOut(share: number): number {
  const t = Math.min(1, Math.max(0, share));
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
}

/** How far along its stretch the scroll is, 0…1, before any easing. */
function along({ from, over }: Stretch, units: number): number {
  return Math.min(1, Math.max(0, (units - from) / over));
}

export interface IntroMotion {
  /** How far each has gone, 0 (there) … 1 (gone). */
  type: number;
  copy: number;
  /** How far the lettering's stretch has been scrolled, 0…1, evenly: what its letters wear thin by. */
  worn: number;
  /**
   * How far the page may scroll with each text held where it is, in CSS pixels: the end
   * of its stretch. It leaves from where it stands.
   */
  holds: { type: number; copy: number };
}

/**
 * @param scrolled How far the page has scrolled past the top of the spread, in CSS pixels.
 * @param unit CSS pixels per canvas unit.
 */
export function introMotion(scrolled: number, unit: number): IntroMotion {
  const units = unit > 0 ? Math.max(0, scrolled) / unit : 0;
  const end = ({ from, over }: Stretch) => (from + over) * unit;
  return {
    type: easeInOut(along(LEAVING.type, units)),
    copy: easeInOut(along(LEAVING.copy, units)),
    worn: along(LEAVING.type, units),
    holds: { type: end(LEAVING.type), copy: end(LEAVING.copy) },
  };
}

export interface PhoneIntroMotion {
  /** How visible the spread's texts and signature are, 1…0, and how far they are lifted, in vw. */
  fade: number;
  lift: number;
}

/**
 * On phones the spread is several screens long and is read while it scrolls, so it
 * leaves over its whole length.
 *
 * @param progress How much of the spread has scrolled past the top of the screen, 0…1.
 */
export function phoneIntroMotion(progress: number): PhoneIntroMotion {
  const p = Math.min(1, Math.max(0, progress));
  return { fade: 1 - p, lift: -5 * p };
}
