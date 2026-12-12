/** The longest step integrated at once; longer intervals are split up. */
const STEP = 1 / 120;

/**
 * A spring's damping at a share of the bounce it was made with (`bounce` in
 * src/lib/effects.ts). At 1 it is as made. Towards 0 it comes to rest ever more plainly,
 * and at 0 without swinging past at all (critical damping: never slower than that, or it
 * would creep). Above 1 it swings further: twice the bounce is half the damping.
 */
export function swing(damping: number, bounce: number): number {
  if (bounce >= 1) return damping / bounce;
  return damping >= 1 ? damping : 1 - (1 - damping) * Math.max(0, bounce);
}

/** A value that follows a target like a weight on a damped spring. */
export class Spring {
  value: number;
  velocity = 0;

  /**
   * @param frequency How quickly the value follows, in radians per second.
   * @param damping 1 is critical damping, the fastest approach that does not swing past
   *   the target. Lower values overshoot more.
   */
  constructor(
    private readonly frequency: number,
    private readonly damping: number,
    value = 0,
  ) {
    this.value = value;
  }

  /**
   * Moves towards `target` for `seconds`.
   * @param bounce How far it swings past, as a share of what it was made with (`swing`).
   */
  step(target: number, seconds: number, bounce = 1): void {
    const stiffness = this.frequency ** 2;
    const friction = 2 * swing(this.damping, bounce) * this.frequency;
    for (let remaining = seconds; remaining > 0; remaining -= STEP) {
      const dt = Math.min(remaining, STEP);
      this.velocity += (stiffness * (target - this.value) - friction * this.velocity) * dt;
      this.value += this.velocity * dt;
    }
  }

  /**
   * Stops at `target` once the value is within `distance` of it and slower than `speed`
   * (per second). Says whether the spring now rests there.
   */
  settle(target: number, distance: number, speed: number): boolean {
    if (Math.abs(this.value - target) < distance && Math.abs(this.velocity) < speed) {
      this.value = target;
      this.velocity = 0;
    }
    return this.value === target && this.velocity === 0;
  }
}
