import type { Place } from './drag';

/** How many rings one picture carries at a time. */
export const DROPS = 5;
/** How fast a ring spreads, in CSS pixels per second. */
export const RIPPLE_SPEED = 340;
/** How long a ring lasts, in seconds. */
export const RIPPLE_LIFE = 1.6;
/** How far the pointer travels between two drops, in CSS pixels. */
const SPACING = 70;
/** At this pointer speed (px per second) a drop has full strength. */
const FULL_SPEED = 900;
/** The strength of a drop from a pointer that barely moves. */
const FAINTEST = 0.35;

export interface Drop extends Place {
  /** Seconds since it fell. */
  age: number;
  /** 0…1; 0 once the ring has died away. */
  strength: number;
}

/**
 * Rings on a picture, like on water. The pointer lets a drop fall where it comes onto
 * the picture and at intervals as it moves on. Drops fall no faster than old rings die
 * away, so there is always a free one.
 */
export class Ripples {
  readonly drops: Drop[] = Array.from({ length: DROPS }, () => ({
    x: 0,
    y: 0,
    age: RIPPLE_LIFE,
    strength: 0,
  }));
  private travelled = SPACING;
  private sinceDrop = RIPPLE_LIFE;
  private next = 0;

  /** True once every ring has died away. */
  get resting(): boolean {
    return this.drops.every((drop) => drop.strength === 0);
  }

  /**
   * @param at The pointer's place on the frame, if it is on it.
   * @param moved How far the pointer moved since the last step, in CSS pixels.
   */
  step(at: Place | undefined, moved: number, seconds: number) {
    if (seconds <= 0) return;
    for (const drop of this.drops) {
      if (drop.strength === 0) continue;
      drop.age += seconds;
      if (drop.age >= RIPPLE_LIFE) drop.strength = 0;
    }
    this.sinceDrop += seconds;
    if (!at) {
      // Coming back onto the picture lets a drop fall at once.
      this.travelled = SPACING;
      return;
    }
    this.travelled += moved;
    if (this.travelled < SPACING || this.sinceDrop < RIPPLE_LIFE / DROPS) return;
    const drop = this.drops[this.next];
    if (!drop) return;
    drop.x = at.x;
    drop.y = at.y;
    drop.age = 0;
    drop.strength = Math.max(FAINTEST, Math.min(1, moved / seconds / FULL_SPEED));
    this.next = (this.next + 1) % DROPS;
    this.travelled = 0;
    this.sinceDrop = 0;
  }
}

/** A drop's ring: its radius in CSS pixels, and what is left of its strength (0…1). */
export function ringOf(drop: Drop): { radius: number; strength: number } {
  const left = Math.max(0, 1 - drop.age / RIPPLE_LIFE);
  return { radius: RIPPLE_SPEED * drop.age, strength: drop.strength * left * left };
}
