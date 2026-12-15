/**
 * The cursor's ring and trail, as numbers. They are the original site's: read from its
 * own code (the script in its page's head), number for number, and kept that way. Change
 * one only to follow a change there.
 *
 * The ring and the trail are worked out once a frame, as the original does, so their
 * speeds are per frame: on a faster screen the ring answers a little less and settles
 * sooner, there as here.
 */

/** The trail: a line of dabs a few pixels apart, each fading for as long as `lasts`. */
export const TRAIL = {
  /** The line's width, in CSS pixels, and how far a fast stroke thins or a slow one may grow. */
  width: 3,
  thinnest: 0.6,
  widest: 1.3,
  /** A fast stroke is thinner by this share of the distance between its dabs. */
  thins: 0.1,
  /** How long a dab is seen, in milliseconds. */
  lasts: 2000,
  /** A dab at least every so many pixels along the stroke. */
  step: 4,
  /** The line's own strength, at its newest. */
  alpha: 0.9,
  /**
   * The grain: each stretch is drawn a second time, thinner and fainter, pushed off the
   * line by up to half of `rough` pixels.
   */
  rough: 10,
  grainAlpha: 0.35,
  grainWidth: 0.35,
} as const;

/** One dab of the trail. */
export interface Dab {
  x: number;
  y: number;
  /** When the pen was there, in the clock the page paints by. */
  time: number;
  /** The line's width up to this dab. */
  width: number;
  /** What its grain is worked out from. */
  seed: number;
  /** The pen was put down here: no line leads to this dab. */
  starts?: boolean;
}

/** The original's noise: a number from 0 to 1 that a seed always gives again. */
export function seedNoise(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

/**
 * How far off the line a dab's grain lies, in CSS pixels, across and down alike. (The
 * original works out two numbers, which on its one pass are the same one: its grain
 * lies along one diagonal, and that is how it looks.)
 */
export function grainShift(seed: number): number {
  return (seedNoise(seed) - 0.5) * TRAIL.rough;
}

/**
 * The dabs a move of the pen adds: one where it is now, and, if it came further than a
 * step, one every step of the way, their times spread over the move.
 *
 * @param last The dab the pen was at, if it is still down.
 * @param random A number from 0 to 1 for each dab's seed.
 */
export function strokeTo(
  last: Dab | undefined,
  x: number,
  y: number,
  time: number,
  random: () => number = Math.random,
): Dab[] {
  const seed = () => random() * 100;
  if (!last) return [{ x, y, time, width: TRAIL.width, seed: seed(), starts: true }];
  const far = Math.hypot(x - last.x, y - last.y);
  if (far <= TRAIL.step) return [{ x, y, time, width: TRAIL.width, seed: seed() }];
  const steps = Math.ceil(far / TRAIL.step);
  const width = Math.max(
    TRAIL.width * TRAIL.thinnest,
    Math.min(TRAIL.width * TRAIL.widest, TRAIL.width - (far / steps) * TRAIL.thins),
  );
  return Array.from({ length: steps }, (_, index) => {
    const share = (index + 1) / steps;
    return {
      x: last.x + (x - last.x) * share,
      y: last.y + (y - last.y) * share,
      time: last.time + (time - last.time) * share,
      width,
      seed: seed(),
    };
  });
}

/** How strong a dab still is at `now`, from 1 (new) to 0 (gone). */
export function dabStrength(dab: Dab, now: number): number {
  return Math.min(1, Math.max(0, 1 - (now - dab.time) / TRAIL.lasts));
}

/** The ring: 20 pixels in radius at rest, larger and drawn out the faster the pointer goes. */
export const RING = {
  radius: 20,
  /** It grows by this much per pixel the pointer moved in the frame, up to `grows`… */
  perSpeed: 0.4,
  grows: 14,
  /** …and goes this share of the way to its size each frame. */
  eases: 0.15,
  /** It is drawn out along the pointer's way, by this much per pixel, up to `stretch`. */
  stretchPerSpeed: 0.015,
  stretch: 0.35,
  /** Slower than this, in pixels a frame, it is round. */
  roundBelow: 0.5,
} as const;

/** The radius the ring makes for, at `speed` pixels a frame. */
export function ringRadius(speed: number): number {
  return RING.radius + Math.min(RING.grows, speed * RING.perSpeed);
}

/**
 * How the cursor is drawn out at a speed of (`x`, `y`) pixels a frame: `along` its way
 * and, to keep its area, `across` it; at `angle` degrees. Undefined while it is round.
 */
export function ringStretch(x: number, y: number) {
  const speed = Math.hypot(x, y);
  if (speed <= RING.roundBelow) return undefined;
  const along = 1 + Math.min(RING.stretch, speed * RING.stretchPerSpeed);
  return { along, across: 1 / along, angle: (Math.atan2(y, x) * 180) / Math.PI };
}
