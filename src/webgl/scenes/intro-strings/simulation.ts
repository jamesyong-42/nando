/**
 * Vibrating strings: one damped 1D wave equation per string,
 *
 *   ∂²u/∂t² = c² ∂²u/∂x² − γ ∂u/∂t,
 *
 * integrated with semi-implicit Euler at a fixed step. Positions along a string are
 * normalised to 0…1 and offsets are in CSS pixels. Both ends are fixed.
 */
export interface StringPhysics {
  /** Wave speed, in string lengths per second. */
  speed: number;
  /** Velocity damping per second (amplitude halves every ln 2 / (γ/2) seconds). */
  damping: number;
}

export const DEFAULT_PHYSICS: StringPhysics = { speed: 0.55, damping: 3.2 };

/** Fixed simulation step. Stable while speed × STEP × (points − 1) ≤ 1. */
const STEP = 1 / 240;
/** Below these (invisible) amounts a string counts as still and snaps back to rest. */
const REST_OFFSET = 0.1;
const REST_VELOCITY = 2;

export class StringField {
  readonly strings: number;
  readonly points: number;
  readonly physics: StringPhysics;
  private readonly offsets: Float64Array;
  private readonly velocities: Float64Array;
  private pending = 0;
  private still = true;

  constructor(strings: number, points: number, physics: StringPhysics = DEFAULT_PHYSICS) {
    if (points < 3) throw new RangeError('A string needs at least three points');
    if (physics.speed * STEP * (points - 1) > 1) throw new RangeError('Unstable: lower the speed');
    this.strings = strings;
    this.points = points;
    this.physics = physics;
    this.offsets = new Float64Array(strings * points);
    this.velocities = new Float64Array(strings * points);
  }

  /** True when every string is at rest. */
  get settled() {
    return this.still;
  }

  /** The displacement of one point, in CSS pixels. */
  offset(string: number, point: number) {
    return this.offsets[string * this.points + point] ?? 0;
  }

  /**
   * Plucks a string: adds `strength` px/s of velocity as a Gaussian of width `spread`
   * (in string lengths) around `position` (0…1).
   */
  pluck(string: number, position: number, strength: number, spread = 0.025) {
    if (string < 0 || string >= this.strings || strength === 0) return;
    const base = string * this.points;
    for (let i = 1; i < this.points - 1; i++) {
      const distance = (i / (this.points - 1) - position) / spread;
      this.velocities[base + i] =
        (this.velocities[base + i] ?? 0) + strength * Math.exp(-distance * distance);
    }
    this.still = false;
  }

  /** Advances the simulation by `delta` seconds. */
  step(delta: number) {
    if (this.still) return;
    this.pending = Math.min(this.pending + delta, 0.25);
    const { offsets: u, velocities: v } = this;
    const stiffness = (this.physics.speed * (this.points - 1)) ** 2;
    const damping = this.physics.damping;
    while (this.pending >= STEP) {
      this.pending -= STEP;
      for (let s = 0; s < this.strings; s++) {
        const base = s * this.points;
        for (let i = base + 1; i < base + this.points - 1; i++) {
          const curvature = (u[i - 1] ?? 0) - 2 * (u[i] ?? 0) + (u[i + 1] ?? 0);
          v[i] = (v[i] ?? 0) + (stiffness * curvature - damping * (v[i] ?? 0)) * STEP;
        }
        for (let i = base + 1; i < base + this.points - 1; i++) {
          u[i] = (u[i] ?? 0) + (v[i] ?? 0) * STEP;
        }
      }
    }
    let largestOffset = 0;
    let largestVelocity = 0;
    for (let i = 0; i < u.length; i++) {
      largestOffset = Math.max(largestOffset, Math.abs(u[i] ?? 0));
      largestVelocity = Math.max(largestVelocity, Math.abs(v[i] ?? 0));
    }
    if (largestOffset < REST_OFFSET && largestVelocity < REST_VELOCITY) {
      u.fill(0);
      v.fill(0);
      this.pending = 0;
      this.still = true;
    }
  }
}
