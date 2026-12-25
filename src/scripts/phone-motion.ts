import type { GENTLE } from '../lib/panel-effects';
import type { Motion } from '../lib/schema';
import {
  GENTLE_REACH,
  gentleShift,
  parsePhoneMotion,
  phoneProgress,
  phoneStyle,
} from './lib/phone-motion';
import { PHONE, REDUCED_MOTION, media } from './lib/preferences';
import { riseOf } from './lib/rise';

/** Canvas units across a composition, on the desktop and on a phone. */
const DESKTOP_UNITS = 1024;
const PHONE_UNITS = 320;

const PROPERTIES = ['--move-x', '--move-y', '--scale', '--rotate', '--fade'];

type Travel = Motion | typeof GENTLE;

const read = (said: string | undefined): Travel | undefined =>
  said === 'gentle' ? said : parsePhoneMotion(said);

interface Entry {
  /** How the panel travels on the desktop canvas, and on a phone's. */
  desk: Travel | undefined;
  phone: Travel | undefined;
  /** The panel's top on the page, in px, without its motion. */
  top: number;
  height: number;
}

/**
 * Readymag's scroll motion in a case study: a panel travels as the page scrolls, by the
 * original's sums (lib/phone-motion.ts). The desktop canvas has its own motion
 * (`motion`, `data-desk-motion`) and a phone canvas its own (`phoneMotion`,
 * `data-phone-motion`); a panel that has none may have the gentle one instead. The
 * gallery's cards are moved by src/scripts/motion.ts.
 *
 * With a reduced-motion preference nothing follows the scroll. On a phone every panel
 * then stands where its travel ends: that is the page as it was composed, and where the
 * travel begins a picture can be half outside the window. On the desktop every panel
 * stands where it was set.
 *
 * Every panel is worked out at every frame, from where it stood when it was measured:
 * a panel that waits beside the window is clipped by the page, and no observer would
 * ever report it near.
 */
export function setupPhoneMotion() {
  const phone = media(PHONE);
  const calm = media(REDUCED_MOTION);
  const entries = new Map<HTMLElement, Entry>();
  for (const element of document.querySelectorAll<HTMLElement>(
    '[data-desk-motion], [data-phone-motion]',
  )) {
    const desk = read(element.dataset.deskMotion);
    const narrow = read(element.dataset.phoneMotion);
    if (desk || narrow) entries.set(element, { desk, phone: narrow, top: 0, height: 0 });
  }
  const stage = document.querySelector<HTMLElement>('.case-composition');
  if (!stage || entries.size === 0) return;
  const canvas = stage.classList.contains('phone-canvas');
  let scheduled = 0;

  function measure() {
    // The motion is on the panel's content, so the panel itself stands where it was set
    // (but for what it has still to rise: src/scripts/rise.ts).
    for (const [element, entry] of entries) {
      const box = element.getBoundingClientRect();
      entry.top = box.top + window.scrollY - riseOf(element);
      entry.height = box.height;
    }
    schedule();
  }

  function gentle(entry: Entry, narrow: boolean, scale: number) {
    const middle = entry.top + entry.height / 2 - window.scrollY;
    const reach = GENTLE_REACH[narrow ? 'phone' : 'desktop'];
    return { '--move-y': `${gentleShift(middle, innerHeight, reach, scale, devicePixelRatio)}px` };
  }

  function travelled(motion: Motion, entry: Entry, scale: number) {
    const progress = calm.matches
      ? 1
      : phoneProgress(motion, {
          elementTop: entry.top,
          scrollY: window.scrollY,
          viewportHeight: innerHeight,
          scale,
        });
    return phoneStyle(motion, scale, progress, devicePixelRatio);
  }

  function draw() {
    scheduled = 0;
    if (!stage) return;
    const narrow = phone.matches;
    const scale = stage.clientWidth / (narrow ? PHONE_UNITS : DESKTOP_UNITS);
    for (const [element, entry] of entries) {
      const motion = narrow ? (canvas ? entry.phone : undefined) : entry.desk;
      if (!motion || (calm.matches && (!narrow || motion === 'gentle'))) {
        for (const property of PROPERTIES) element.style.removeProperty(property);
        continue;
      }
      const style: Record<string, string> =
        motion === 'gentle' ? gentle(entry, narrow, scale) : travelled(motion, entry, scale);
      for (const property of PROPERTIES) {
        const value = style[property];
        if (value === undefined) element.style.removeProperty(property);
        else element.style.setProperty(property, value);
      }
    }
  }

  function schedule() {
    if (!scheduled) scheduled = requestAnimationFrame(draw);
  }

  measure();
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  phone.addEventListener('change', measure);
  calm.addEventListener('change', measure);
}
