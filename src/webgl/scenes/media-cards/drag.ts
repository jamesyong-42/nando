import { Spring } from '../../../scripts/lib/spring';

/** The pull is this many seconds of the pointer's movement. */
const HOLD = 0.026;
/** The longest pull, as a fraction of the frame's shorter side. */
export const DRAG_LIMIT = 0.075;
/** How far around the pointer the picture is held, as a fraction of the shorter side. */
export const DRAG_REACH = 0.42;
/** How quickly the picture follows (radians per second), and how far it swings back. */
const FREQUENCY = 11;
const DAMPING = 0.52;
/** Below these (px, px per second), with the pointer still, the picture is at rest. */
const REST = 0.05;
const REST_SPEED = 2;

/** A place on a frame: 0…1 from its top-left corner. */
export interface Place {
  x: number;
  y: number;
}

/**
 * The picture pulled along by the pointer. Where the pointer is, the picture is held
 * and follows its movement on a soft spring; when the pointer stops, the picture swings
 * back and past, like jelly.
 */
export class Drag {
  /** Where the picture is held. */
  x = 0.5;
  y = 0.5;
  private readonly horizontal = new Spring(FREQUENCY, DAMPING);
  private readonly vertical = new Spring(FREQUENCY, DAMPING);
  private still = true;

  /** How far the picture is pulled where it is held, in CSS pixels. */
  get pullX(): number {
    return this.horizontal.value;
  }
  get pullY(): number {
    return this.vertical.value;
  }

  /** True once the picture has come back to rest. */
  get resting(): boolean {
    return this.still;
  }

  /**
   * @param at The pointer's place on the frame, if it is on it.
   * @param speedX How fast the pointer moves, in CSS pixels per second.
   * @param side The frame's shorter side, in CSS pixels.
   * @param pull How far it is pulled, as a share of what it was designed with, and
   * @param bounce how far it swings back past (`pull` and `bounce` in src/lib/effects.ts).
   */
  step(
    at: Place | undefined,
    speedX: number,
    speedY: number,
    side: number,
    seconds: number,
    pull = 1,
    bounce = 1,
  ) {
    if (seconds <= 0) return;
    let targetX = 0;
    let targetY = 0;
    if (at) {
      this.x = at.x;
      this.y = at.y;
      targetX = speedX * HOLD * pull;
      targetY = speedY * HOLD * pull;
      const length = Math.hypot(targetX, targetY);
      const limit = side * DRAG_LIMIT * pull;
      if (length > limit) {
        targetX *= limit / length;
        targetY *= limit / length;
      }
    }
    this.horizontal.step(targetX, seconds, bounce);
    this.vertical.step(targetY, seconds, bounce);
    const idle = targetX === 0 && targetY === 0;
    this.still =
      idle &&
      // Both, even if the first is still moving.
      [this.horizontal, this.vertical]
        .map((spring) => spring.settle(0, REST, REST_SPEED))
        .every(Boolean);
  }
}
