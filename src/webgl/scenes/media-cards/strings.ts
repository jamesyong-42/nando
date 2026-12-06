/** A string is about this wide, in CSS pixels. */
const WIDTH = 7;
const FEWEST = 16;
const MOST = 200;
/** How strongly a string pulls back to rest (it swings at about 20 radians per second)… */
const STIFFNESS = 20 ** 2;
/**
 * …how strongly it pulls on its neighbours (a pluck spreads at about 12 strings per
 * second). Much more, and a pluck is shared out among the neighbours before it shows…
 */
const TENSION = 12 ** 2;
/** …and how quickly it dies down. */
const FRICTION = 2 * 0.11 * 20;
/** The longest step integrated at once; well inside what stays stable. */
const STEP = 1 / 240;
/** The speed a full pluck gives a string, in its travel per second. */
const KICK = 16;
/** At this pointer speed (px per second) a pluck is full. */
const FULL_SPEED = 1000;
/** Slower than this and nearer to rest than this, everywhere, the strings are still. */
const REST = 0.004;
const REST_SPEED = 0.05;

/** How many strings a picture of this width (CSS pixels) is cut into. */
export function stringCount(width: number): number {
  return Math.max(FEWEST, Math.min(MOST, Math.round(width / WIDTH)));
}

/**
 * A picture cut into vertical strings that the pointer plucks as it crosses them. Each
 * string slides along its length, pulls back to rest and pulls on its neighbours, so a
 * pluck runs out sideways as a wave.
 */
export class Strings {
  /** How far each string has slid: −1…1 of its travel, 0 at rest. */
  readonly position: Float32Array;
  private readonly velocity: Float32Array;
  private still = true;

  constructor(readonly count: number) {
    this.position = new Float32Array(count);
    this.velocity = new Float32Array(count);
  }

  /** True once every string is back at rest. */
  get resting(): boolean {
    return this.still;
  }

  /**
   * The pointer moved across the picture from `from` to `to` (0…1 from the left) at
   * `speed` px per second, negative to the left. Every string it came onto is plucked.
   */
  pluck(from: number, to: number, speed: number) {
    const kick = Math.max(-1, Math.min(1, speed / FULL_SPEED)) * KICK;
    const start = Math.floor(from * this.count);
    const end = Math.floor(to * this.count);
    if (kick === 0 || start === end) return;
    // The string the pointer started on was plucked when it came onto that one.
    const first = Math.max(0, end > start ? start + 1 : end);
    const last = Math.min(this.count - 1, end > start ? end : start - 1);
    for (let index = first; index <= last; index++) {
      const velocity = (this.velocity[index] ?? 0) + kick;
      this.velocity[index] = Math.max(-KICK, Math.min(KICK, velocity));
      this.still = false;
    }
  }

  step(seconds: number) {
    if (this.still) return;
    const { position, velocity, count } = this;
    for (let remaining = seconds; remaining > 0; remaining -= STEP) {
      const dt = Math.min(remaining, STEP);
      for (let index = 0; index < count; index++) {
        const here = position[index] ?? 0;
        // The outermost strings have no neighbour on one side: nothing pulls there.
        const left = position[index - 1] ?? here;
        const right = position[index + 1] ?? here;
        const speed = velocity[index] ?? 0;
        const force = TENSION * (left + right - 2 * here) - STIFFNESS * here - FRICTION * speed;
        velocity[index] = speed + force * dt;
      }
      for (let index = 0; index < count; index++) {
        const next = (position[index] ?? 0) + (velocity[index] ?? 0) * dt;
        // A string stops dead at the end of its travel.
        if (Math.abs(next) > 1) velocity[index] = 0;
        position[index] = Math.max(-1, Math.min(1, next));
      }
    }
    for (let index = 0; index < count; index++) {
      if (Math.abs(position[index] ?? 0) > REST || Math.abs(velocity[index] ?? 0) > REST_SPEED) {
        return;
      }
    }
    position.fill(0);
    velocity.fill(0);
    this.still = true;
  }

  /** Writes each string's position as a byte, for a texture: 128 is rest. */
  write(bytes: Uint8Array) {
    for (let index = 0; index < this.count; index++) {
      const position = Math.max(-1, Math.min(1, this.position[index] ?? 0));
      bytes[index] = Math.round(128 + position * 127);
    }
  }
}
