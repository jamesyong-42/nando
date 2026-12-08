/**
 * How the opening spread leaves as the page scrolls on, measured on the original site:
 * each thing goes on the same curve, over its own stretch of the scroll, in units of the
 * 1024-unit canvas. The lettering goes first, then the statement, the label more slowly
 * (the original's word "Scroll"; the sound button now), and the signature grows through
 * the window as it fades. Pure, so it can be tested.
 */

/** A stretch of the scroll, in canvas units from the top of the page. */
interface Stretch {
  from: number;
  over: number;
}

export const LEAVING = {
  type: { from: 0, over: 50 },
  copy: { from: 25, over: 50 },
  label: { from: 25, over: 128 },
  logo: { from: 0, over: 120 },
} as const satisfies Record<string, Stretch>;

/** How many times its size the signature has grown to when it is gone. */
export const LOGO_GROWTH = 40;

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
  label: number;
  logo: number;
  /** How far the lettering's stretch has been scrolled, 0…1, evenly: what its letters wear thin by. */
  worn: number;
  /**
   * How far the page may scroll with each text held where it is, in CSS pixels: the end
   * of its stretch. It leaves from where it stands.
   */
  holds: { type: number; copy: number; label: number };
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
    label: easeInOut(along(LEAVING.label, units)),
    logo: easeInOut(along(LEAVING.logo, units)),
    worn: along(LEAVING.type, units),
    holds: { type: end(LEAVING.type), copy: end(LEAVING.copy), label: end(LEAVING.label) },
  };
}

export interface PhoneIntroMotion {
  /** How visible the lettering and the statement are, 1…0, and how far they are lifted, in vw. */
  fade: number;
  lift: number;
  logoScale: number;
  logoOpacity: number;
}

/**
 * On phones the spread is several screens long and is read while it scrolls, so it
 * leaves over its whole length.
 *
 * @param progress How much of the spread has scrolled past the top of the screen, 0…1.
 */
export function phoneIntroMotion(progress: number): PhoneIntroMotion {
  const p = Math.min(1, Math.max(0, progress));
  return {
    fade: 1 - p,
    lift: -5 * p,
    logoScale: 1 + (LOGO_GROWTH - 1) * p * p,
    logoOpacity: Math.max(0, 1 - p * 1.7),
  };
}
