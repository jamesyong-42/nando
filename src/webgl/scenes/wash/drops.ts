/**
 * Drops thrown off the wash: each flies on from where it left the edge, is pulled back
 * and shrinks. Positions are CSS pixels in the window.
 */
export interface Drop {
  x: number;
  y: number;
  radius: number;
  speedX: number;
  speedY: number;
  /** What pulls it back, per second squared. */
  pullX: number;
  pullY: number;
  /** How quickly it shrinks, in pixels of radius per second. */
  shrink: number;
  age: number;
}

/** A drop smaller than this has gone. */
const GONE = 1.5;
/** A drop may sink back into the wash once it is this old, in seconds. */
const SINK_AFTER = 0.12;

export class Drops {
  readonly drops: Drop[] = [];

  /** @param most How many drops there may be at once (the shader draws that many). */
  constructor(private readonly most: number) {}

  /** Throws a drop, unless there are as many as there may be. */
  add(drop: Omit<Drop, 'age'>) {
    if (this.drops.length < this.most) this.drops.push({ ...drop, age: 0 });
  }

  clear() {
    this.drops.length = 0;
  }

  /**
   * Advances by `delta` seconds. A drop goes once it has shrunk away or sunk back into
   * the wash.
   *
   * @param depth How deep in the wash a point of the window lies, in CSS pixels
   *   (negative outside it).
   */
  step(delta: number, depth: (x: number, y: number) => number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      if (!drop) continue;
      drop.age += delta;
      drop.speedX += drop.pullX * delta;
      drop.speedY += drop.pullY * delta;
      drop.x += drop.speedX * delta;
      drop.y += drop.speedY * delta;
      drop.radius -= drop.shrink * delta;
      const sunk = drop.age > SINK_AFTER && depth(drop.x, drop.y) > drop.radius;
      if (drop.radius < GONE || sunk) this.drops.splice(i, 1);
    }
  }
}
