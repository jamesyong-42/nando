import type { Motion } from '../lib/schema';
import { parsePhoneMotion, phoneProgress, phoneStyle } from './lib/phone-motion';
import { PHONE, REDUCED_MOTION, media } from './lib/preferences';

/** Canvas units across a composition, on the desktop and on a phone. */
const DESKTOP_UNITS = 1024;
const PHONE_UNITS = 320;

const PROPERTIES = ['--move-x', '--move-y', '--scale', '--rotate', '--fade'];

interface Entry {
  /** How the panel travels on the desktop canvas, and on a phone's. */
  desk: Motion | undefined;
  phone: Motion | undefined;
  /** The panel's top on the page, in px, without its motion. */
  top: number;
}

/**
 * Readymag's scroll motion in a case study: a panel travels as the page scrolls, by the
 * original's sums (lib/phone-motion.ts). The desktop canvas has its own motion
 * (`motion`, `data-desk-motion`) and a phone canvas its own (`phoneMotion`,
 * `data-phone-motion`). The gallery's cards are moved by src/scripts/motion.ts.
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
    const desk = parsePhoneMotion(element.dataset.deskMotion);
    const narrow = parsePhoneMotion(element.dataset.phoneMotion);
    if (desk || narrow) entries.set(element, { desk, phone: narrow, top: 0 });
  }
  const stage = document.querySelector<HTMLElement>('.case-composition');
  if (!stage || entries.size === 0) return;
  const canvas = stage.classList.contains('phone-canvas');
  let scheduled = 0;

  function measure() {
    // The motion is on the panel's content, so the panel itself stands where it was set.
    for (const [element, entry] of entries)
      entry.top = element.getBoundingClientRect().top + window.scrollY;
    schedule();
  }

  function draw() {
    scheduled = 0;
    if (!stage) return;
    const narrow = phone.matches;
    const scale = stage.clientWidth / (narrow ? PHONE_UNITS : DESKTOP_UNITS);
    for (const [element, entry] of entries) {
      const motion = narrow ? (canvas ? entry.phone : undefined) : entry.desk;
      if (!motion || (!narrow && calm.matches)) {
        for (const property of PROPERTIES) element.style.removeProperty(property);
        continue;
      }
      const progress = calm.matches
        ? 1
        : phoneProgress(motion, {
            elementTop: entry.top,
            scrollY: window.scrollY,
            viewportHeight: innerHeight,
            scale,
          });
      const style: Record<string, string> = phoneStyle(motion, scale, progress, devicePixelRatio);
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
