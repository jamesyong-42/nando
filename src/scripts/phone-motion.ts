import type { Motion } from '../lib/schema';
import { parsePhoneMotion, phoneProgress, phoneStyle } from './lib/phone-motion';
import { PHONE, REDUCED_MOTION, media } from './lib/preferences';

/** Canvas units across a phone composition. */
const UNITS = 320;

interface Entry {
  motion: Motion;
  /** The panel's top on the page, in px, without its motion. */
  top: number;
}

/**
 * Readymag's scroll motion on a phone canvas (`phoneMotion`, `data-phone-motion`): the
 * panel travels as the page scrolls, by the original's sums as measured on a phone
 * (lib/phone-motion.ts). The desktop's motion (src/scripts/motion.ts) leaves phones alone.
 *
 * With a reduced-motion preference nothing follows the scroll: every panel stands where
 * its travel ends. That is the page as it was composed; where the travel begins, a
 * picture can still be half outside the window.
 *
 * Every panel is worked out at every frame, from where it stood when it was measured:
 * a panel that waits beside the window is clipped by the page, and no observer would
 * ever report it near.
 */
export function setupPhoneMotion() {
  const phone = media(PHONE);
  const calm = media(REDUCED_MOTION);
  const entries = new Map<HTMLElement, Entry>();
  for (const element of document.querySelectorAll<HTMLElement>('[data-phone-motion]')) {
    const motion = parsePhoneMotion(element.dataset.phoneMotion);
    if (motion) entries.set(element, { motion, top: 0 });
  }
  const stage = document.querySelector<HTMLElement>('.phone-canvas');
  if (!stage || entries.size === 0) return;
  let scheduled = 0;
  let moving = false;

  function measure() {
    // The motion is on the panel's content, so the panel itself stands where it was set.
    for (const [element, entry] of entries)
      entry.top = element.getBoundingClientRect().top + window.scrollY;
    schedule();
  }

  function draw() {
    scheduled = 0;
    if (!stage) return;
    if (!phone.matches) {
      if (moving)
        for (const element of entries.keys())
          for (const property of ['--move-x', '--move-y', '--scale', '--rotate'])
            element.style.removeProperty(property);
      moving = false;
      return;
    }
    moving = true;
    const scale = stage.clientWidth / UNITS;
    for (const [element, { motion, top }] of entries) {
      const progress = calm.matches
        ? 1
        : phoneProgress(motion, {
            elementTop: top,
            scrollY: window.scrollY,
            viewportHeight: innerHeight,
            scale,
          });
      const style = phoneStyle(motion, scale, progress, devicePixelRatio);
      for (const [property, value] of Object.entries(style))
        element.style.setProperty(property, value);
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
