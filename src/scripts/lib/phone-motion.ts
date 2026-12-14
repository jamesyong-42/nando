import type { Motion } from '../../lib/schema';
import type { Viewport } from './scroll-motion';

/**
 * How a panel of a phone canvas travels with the scroll (`phoneMotion`). The sums are the
 * original's, measured there on a phone-sized window, step by step (the cases are in the
 * tests beside this file):
 *
 * - The travel starts as the panel's top meets the bottom of the window, `offset` units of
 *   scrolling later (earlier, when it is negative).
 * - A panel that moves is under way for its longest move divided by `speed`: at speed 0.5
 *   it moves half as far as the page scrolls. Its size and angle change over the same way.
 * - A panel that only changes its size or angle has no move to go by, and takes `PLAIN`
 *   units of scrolling at speed 1: the two such steps that could be timed to their end
 *   came out at 295 and about 300 units.
 * - The original has several easings; here every step is eased slow-fast-slow, which is
 *   its commonest. A step it eases otherwise is a few px off half-way, and ends alike.
 *
 * The desktop's motion (scroll-motion.ts) was set up otherwise and has not been measured
 * against the original this way: change it only with such measurements in hand.
 */
export const PLAIN = 300;

/** How far along its travel a panel is, from 0 to 1, eased slow-fast-slow. */
export function phoneProgress(motion: Motion, view: Viewport): number {
  const start = Math.max(
    0,
    view.elementTop - view.viewportHeight + (motion.offset ?? 0) * view.scale,
  );
  const move = Math.max(Math.abs(motion.x ?? 0), Math.abs(motion.y ?? 0));
  const length = ((move || PLAIN) / (motion.speed ?? 0.3)) * view.scale;
  const t = Math.min(1, Math.max(0, (view.scrollY - start) / length));
  return t * t * (3 - 2 * t);
}

/**
 * The custom properties `.panel-content` is moved by, as the desktop's motion writes them.
 * The size and the angle run from `fromScale` and `fromRotate`, where a panel has them.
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
  };
}

const KEYS = ['x', 'y', 'scale', 'rotate', 'speed', 'offset', 'fromScale', 'fromRotate'] as const;
const isKey = (key: string): key is keyof Motion => (KEYS as readonly string[]).includes(key);

/**
 * Parses a `data-phone-motion` attribute. Returns undefined for anything that is not
 * motion. (Not scroll-motion.ts's parser: the opening page loads that one, and has no
 * room for what only a phone canvas needs.)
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
  const motion: Motion = {};
  for (const [key, amount] of Object.entries(value as Record<string, unknown>)) {
    if (!isKey(key) || typeof amount !== 'number') return undefined;
    motion[key] = amount;
  }
  return motion;
}
