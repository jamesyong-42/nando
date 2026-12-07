/**
 * The edge of the wash: a row of points along it, each a weight on a spring that is
 * also tied to its neighbours. A point's offset is how far it runs ahead of the edge's
 * own place, in CSS pixels (negative: it trails). Pulled towards targets that change,
 * the row rolls, overshoots and settles, as a liquid's surface does.
 */
export interface EdgePhysics {
  /** How hard a point is pulled to its target, per second squared. */
  stiffness: number;
  /** How hard it is pulled level with its neighbours, per second squared. */
  coupling: number;
  /** How quickly movement dies away, per second. */
  damping: number;
  /** No point strays further than this from the edge's place, in CSS pixels. */
  limit: number;
}

/** The longest step integrated at once. Stable while (stiffness + 4 × coupling) × STEP² < 1. */
const STEP = 1 / 240;
/** Below these (invisible) amounts the edge counts as still. */
const REST_OFFSET = 0.05;
const REST_SPEED = 1;

export class Edge {
  readonly points: number;
  readonly offsets: Float32Array;
  private readonly speeds: Float32Array;
  private readonly physics: EdgePhysics;
  private still = true;

  constructor(points: number, physics: EdgePhysics) {
    if (points < 2) throw new RangeError('An edge needs at least two points');
    if ((physics.stiffness + 4 * physics.coupling) * STEP * STEP >= 1) {
      throw new RangeError('Unstable: lower the stiffness or the coupling');
    }
    this.points = points;
    this.physics = physics;
    this.offsets = new Float32Array(points);
    this.speeds = new Float32Array(points);
  }

  /** True when every point rests on its target. */
  get settled() {
    return this.still;
  }

  /** Lays the edge flat and still. */
  rest() {
    this.offsets.fill(0);
    this.speeds.fill(0);
    this.still = true;
  }

  /**
   * Advances by `delta` seconds, each point pulled towards `targets` (one per point,
   * CSS pixels ahead of the edge's place).
   */
  step(delta: number, targets: ArrayLike<number>) {
    const { stiffness, coupling, damping, limit } = this.physics;
    const { offsets, speeds, points } = this;
    for (let remaining = delta; remaining > 0; remaining -= STEP) {
      const dt = Math.min(remaining, STEP);
      // Speeds first, from the offsets as they stand, then the offsets from the new speeds.
      for (let i = 0; i < points; i++) {
        const own = offsets[i] ?? 0;
        // The ends have one neighbour; the missing one counts as level with them.
        const before = offsets[i - 1] ?? own;
        const after = offsets[i + 1] ?? own;
        const pull = stiffness * ((targets[i] ?? 0) - own) + coupling * (before + after - 2 * own);
        speeds[i] = ((speeds[i] ?? 0) + pull * dt) * Math.max(0, 1 - damping * dt);
      }
      for (let i = 0; i < points; i++) {
        const next = (offsets[i] ?? 0) + (speeds[i] ?? 0) * dt;
        if (Math.abs(next) > limit) {
          offsets[i] = Math.sign(next) * limit;
          speeds[i] = 0;
        } else {
          offsets[i] = next;
        }
      }
    }
    let still = true;
    for (let i = 0; i < points && still; i++) {
      still =
        Math.abs((offsets[i] ?? 0) - (targets[i] ?? 0)) < REST_OFFSET &&
        Math.abs(speeds[i] ?? 0) < REST_SPEED;
    }
    this.still = still;
  }

  /**
   * The offset at `along` (0…1 from the first point to the last), on the smooth curve
   * through the points: the same curve the shader draws.
   */
  at(along: number): number {
    const { offsets, points } = this;
    const place = Math.min(1, Math.max(0, along)) * (points - 1);
    const index = Math.min(points - 2, Math.floor(place));
    const t = place - index;
    const p1 = offsets[index] ?? 0;
    const p2 = offsets[index + 1] ?? 0;
    const p0 = offsets[index - 1] ?? p1;
    const p3 = offsets[index + 2] ?? p2;
    return (
      0.5 *
      (2 * p1 +
        (p2 - p0) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
        (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
    );
  }

  /** The offset of the point that trails most. */
  get least(): number {
    let least = Infinity;
    for (const offset of this.offsets) least = Math.min(least, offset);
    return least;
  }
}
