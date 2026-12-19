import type { Motion } from '../../lib/schema';

export interface Viewport {
  /** The element's top edge in document coordinates, in px. */
  elementTop: number;
  scrollY: number;
  viewportHeight: number;
  /** Rendered px per canvas unit: the composition width / 1024. */
  scale: number;
}

/**
 * How far an element has travelled along its motion path, from 0 to 1 with
 * smoothstep easing. Travel starts when the element is one viewport below the fold
 * (minus `offset` canvas units) and covers `extent / speed` units of scrolling.
 */
export function motionProgress(motion: Motion, view: Viewport): number {
  const start = Math.max(
    0,
    view.elementTop - view.viewportHeight - (motion.offset ?? 0) * view.scale,
  );
  const distance = Math.max(0, view.scrollY - start);
  const extent = Math.max(100, Math.abs(motion.x ?? 0), Math.abs(motion.y ?? 0));
  const t = Math.min(1, (distance * (motion.speed ?? 0.3)) / (extent * view.scale));
  return t * t * (3 - 2 * t);
}

/**
 * The custom properties read by `.panel-content` and `.card-surface` transforms.
 *
 * The move is made in whole device pixels. Chromium paints what a page moves that way
 * anyway, but not a canvas inside it: left a fraction of a pixel off, the canvas that
 * redraws a card's picture (src/webgl/scenes/media-cards) would come out softer than
 * the picture it stands in for.
 *
 * @param ratio Device pixels per CSS pixel.
 */
export function motionStyle(motion: Motion, scale: number, progress: number, ratio = 1) {
  const whole = (pixels: number) => Math.round(pixels * ratio) / ratio;
  return {
    '--move-x': `${whole((motion.x ?? 0) * scale * progress)}px`,
    '--move-y': `${whole((motion.y ?? 0) * scale * progress)}px`,
    '--scale': String(1 + ((motion.scale ?? 100) / 100 - 1) * progress),
    '--rotate': `${(motion.rotate ?? 0) * progress}deg`,
  };
}

const MOTION_KEYS = ['x', 'y', 'scale', 'rotate', 'speed', 'offset'] as const;
const isMotionKey = (key: string): key is (typeof MOTION_KEYS)[number] =>
  (MOTION_KEYS as readonly string[]).includes(key);

/** Parses a `data-motion` attribute. Returns undefined for anything that is not motion. */
export function parseMotion(json: string | undefined): Motion | undefined {
  if (!json) return undefined;
  const value: unknown = JSON.parse(json);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const motion: Motion = {};
  for (const [key, amount] of Object.entries(value as Record<string, unknown>)) {
    if (!isMotionKey(key) || typeof amount !== 'number') return undefined;
    motion[key] = amount;
  }
  return motion;
}
