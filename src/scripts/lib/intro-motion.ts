/**
 * How the opening spread leaves as the page scrolls on, in units of the 1024-unit canvas:
 * the statement first and at once, then the lettering, with the signature that lies on
 * it, while the gallery's cards pass over it. The order and the paces are the owner's
 * choice (24 December 2026), no longer the original's, where the lettering went first,
 * over 50 units, and the statement after it; the slow-fast-slow curve is still its own.
 * Pure, so it can be tested.
 */

/** A stretch of the scroll, in canvas units from the top of the page. */
interface Stretch {
  from: number;
  over: number;
}

/**
 * The statement has gone before a card reaches it, in any window: the first card starts
 * no higher than `WORDS`, and the statement's foot is 436.4 units down.
 */
const COPY: Stretch = { from: 0, over: 40 };
/** Where the first card starts, at the least (`--words` in intro.css). */
const WORDS = 481;
/**
 * The lettering starts to go when the first card is this far down the window, half-way up
 * its last line, and has gone when that card has passed over it and stands under the menu.
 */
const TYPE = { under: 380, over: 290 };

/** @param height The window's, in canvas units: the first card starts at its foot. */
export const leaving = (height: number): Record<'type' | 'copy', Stretch> => ({
  type: { from: Math.max(height, WORDS) - TYPE.under, over: TYPE.over },
  copy: COPY,
});

/**
 * How the menu at the top of the window comes in, where it stands, as the last of the
 * spread's words leave: `held` counts from the end of the lettering's stretch, which lies
 * where the menu does. Where the words are not held but scroll away with the page, it
 * waits for the statement's foot to have gone past it: 433 units down the desktop's
 * canvas, 876 down a phone's (of 320), less what the statement is lifted there. The
 * site's own; the original's menu scrolled in.
 */
export const MENU = {
  held: { from: -50, over: 50 },
  loose: { from: 433, over: 50 },
  phone: { from: 850, over: 50 },
} as const satisfies Record<string, Stretch>;

/**
 * How far the menu has come in, 0…1, for a scroll past the top of the spread, or past the
 * end of the hold where the words are held. `unit`: CSS pixels per unit of the canvas shown.
 */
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
  /** How far each stretch has been scrolled, 0…1, evenly: what the letters wear thin by. */
  worn: { type: number; copy: number };
  /**
   * How far the page may scroll with each text held where it is, in CSS pixels: the end
   * of its stretch. It leaves from where it stands.
   */
  holds: { type: number; copy: number };
}

/**
 * @param scrolled How far the page has scrolled past the top of the spread, in CSS pixels.
 * @param unit CSS pixels per canvas unit.
 * @param height The window's height, in CSS pixels.
 */
export function introMotion(scrolled: number, unit: number, height: number): IntroMotion {
  const units = unit > 0 ? Math.max(0, scrolled) / unit : 0;
  const { type, copy } = leaving(unit > 0 ? height / unit : 0);
  const worn = { type: along(type, units), copy: along(copy, units) };
  const end = ({ from, over }: Stretch) => (from + over) * unit;
  return {
    type: easeInOut(worn.type),
    copy: easeInOut(worn.copy),
    worn,
    holds: { type: end(type), copy: end(copy) },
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
