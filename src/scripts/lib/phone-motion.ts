import type { Motion } from '../../lib/schema';
import type { Viewport } from './scroll-motion';

/**
 * How a panel of a case study travels with the scroll (`motion` on the desktop canvas,
 * `phoneMotion` on a phone's). The sums are the original's, measured there step by step,
 * first on a phone-sized window and then on a desktop's (the cases are in the tests beside
 * this file):
 *
 * - The travel starts as the panel's top meets the bottom of the window (its middle or
 *   its top, where the panel says so: `at`), `offset` units of scrolling later (earlier,
 *   when it is negative).
 * - A panel that moves is under way for the length of its move divided by `speed`: at
 *   speed 0.5 it moves half as far as the page scrolls. Its size, angle and fading change
 *   over the same way.
 * - A panel that only changes its size, angle or opacity has no move to go by, and takes
 *   `PLAIN` units of scrolling at speed 1: the two such steps that could be timed to their
 *   end came out at 295 and about 300 units.
 * - A step is eased slow-fast-slow, by squares: half its way takes half its travel. One
 *   the original eases "out" starts fast and slows down (`ease`). Its other easings, the
 *   ones that go past their end and come back, come out slow-fast-slow as well when it is
 *   the scroll that drives them.
 * - Panels that share one animation in the original travel together, from where the
 *   highest of them starts. Here each says so with a negative `offset`.
 *
 * Measured on the desktop at steps of 20 units, these sums are within a unit of the
 * original at every step, for every kind of travel its case studies have.
 *
 * The gallery's cards keep the older sums (scroll-motion.ts), which the opening page loads.
 */
export const PLAIN = 300;

/** A step's easing: how far along its change it is, `t` of the way through its travel. */
export function eased(ease: Motion['ease'], t: number): number {
  if (ease === 'out') return 1 - (1 - t) ** 2;
  return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2;
}

/** How much of the window's height lies above where a panel's travel starts. */
const STARTS = { center: 0.5, top: 0 } as const;

/** How far along its travel a panel is: 0 before it, 1 after it, eased in between. */
export function phoneProgress(motion: Motion, view: Viewport): number {
  const start = Math.max(
    0,
    view.elementTop -
      view.viewportHeight * (motion.at ? STARTS[motion.at] : 1) +
      (motion.offset ?? 0) * view.scale,
  );
  const move = Math.hypot(motion.x ?? 0, motion.y ?? 0);
  const length = ((move || PLAIN) / (motion.speed ?? 0.3)) * view.scale;
  const t = Math.min(1, Math.max(0, (view.scrollY - start) / length));
  return eased(motion.ease, t);
}

/**
 * The custom properties `.panel-content` is moved by. The size and the angle run from
 * `fromScale` and `fromRotate`, where a panel has them; a panel that fades in says how
 * far it has (`--fade`).
 *
 * @param ratio Device pixels per CSS pixel: the move is made in whole device pixels.
 */
export function phoneStyle(motion: Motion, scale: number, progress: number, ratio = 1) {
  const whole = (pixels: number) => Math.round(pixels * ratio) / ratio;
  const between = (from: number, to: number) => from + (to - from) * progress;
  return {
    '--move-x': `${whole((motion.x ?? 0) * scale * progress)}px`,
    '--move-y': `${whole((motion.y ?? 0) * scale * progress)}px`,
    '--scale': String(between(motion.fromScale ?? 100, motion.scale ?? 100) / 100),
    '--rotate': `${between(motion.fromRotate ?? 0, motion.rotate ?? 0)}deg`,
    ...(motion.fade ? { '--fade': String(Math.min(1, Math.max(0, progress))) } : {}),
  };
}

const NUMBERS = ['x', 'y', 'scale', 'rotate', 'speed', 'offset', 'fromScale', 'fromRotate'];
const WORDS: Record<string, readonly string[]> = {
  at: ['center', 'top'],
  ease: ['out'],
};

/**
 * Parses a `data-desk-motion` or `data-phone-motion` attribute. Returns undefined for
 * anything that is not motion. (Not scroll-motion.ts's parser: the opening page loads
 * that one, and has no room for what only a case study needs.)
 */
export function parsePhoneMotion(json: string | undefined): Motion | undefined {
  if (!json) return undefined;
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return undefined;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const motion: Record<string, unknown> = {};
  for (const [key, amount] of Object.entries(value as Record<string, unknown>)) {
    const fits =
      typeof amount === 'number'
        ? NUMBERS.includes(key)
        : typeof amount === 'string'
          ? (WORDS[key]?.includes(amount) ?? false)
          : key === 'fade' && typeof amount === 'boolean';
    if (!fits) return undefined;
    motion[key] = amount;
  }
  return motion;
}
