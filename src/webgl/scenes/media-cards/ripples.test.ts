import { describe, expect, it } from 'vitest';
import { DROPS, ringOf, RIPPLE_LIFE, RIPPLE_SPEED, Ripples } from './ripples';

const FRAME = 1 / 60;
const live = (ripples: Ripples) => ripples.drops.filter((drop) => drop.strength > 0);

/** Moves the pointer across the frame at `speed` px/s for `seconds`. */
function sweep(ripples: Ripples, speed: number, seconds: number) {
  let most = 0;
  for (let time = 0; time < seconds - 1e-9; time += FRAME) {
    ripples.step({ x: (time / seconds) % 1, y: 0.5 }, speed * FRAME, FRAME);
    most = Math.max(most, live(ripples).length);
  }
  return most;
}

describe('Ripples', () => {
  it('starts at rest', () => {
    expect(new Ripples().resting).toBe(true);
  });

  it('lets a drop fall where the pointer comes onto the picture', () => {
    const ripples = new Ripples();
    ripples.step({ x: 0.25, y: 0.75 }, 0, FRAME);
    expect(live(ripples)).toHaveLength(1);
    expect(live(ripples)[0]).toMatchObject({ x: 0.25, y: 0.75, age: 0 });
    expect(ripples.resting).toBe(false);
  });

  it('lets no more fall while the pointer stays where it is', () => {
    const ripples = new Ripples();
    sweep(ripples, 0, 1);
    expect(live(ripples)).toHaveLength(1);
  });

  it('keeps dropping as the pointer moves on, but never runs out of rings', () => {
    const ripples = new Ripples();
    const most = sweep(ripples, 3000, 6);
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThanOrEqual(DROPS);
    // No ring was cut short to make room for a new one.
    for (const drop of live(ripples)) expect(drop.age).toBeLessThan(RIPPLE_LIFE);
  });

  it('makes stronger rings the faster the pointer moves', () => {
    const slow = new Ripples();
    const fast = new Ripples();
    slow.step({ x: 0.5, y: 0.5 }, 1, FRAME);
    fast.step({ x: 0.5, y: 0.5 }, 40, FRAME);
    expect(live(fast)[0]?.strength).toBeGreaterThan(live(slow)[0]?.strength ?? 1);
    expect(live(fast)[0]?.strength).toBeLessThanOrEqual(1);
  });

  it('dies away once the pointer has left', () => {
    const ripples = new Ripples();
    sweep(ripples, 800, 1);
    for (let time = 0; time < RIPPLE_LIFE + 0.1; time += FRAME) ripples.step(undefined, 0, FRAME);
    expect(ripples.resting).toBe(true);
  });
});

describe('ringOf', () => {
  it('spreads at a steady speed and fades to nothing', () => {
    const drop = { x: 0.5, y: 0.5, age: 0, strength: 0.8 };
    expect(ringOf(drop)).toEqual({ radius: 0, strength: 0.8 });
    const half = ringOf({ ...drop, age: RIPPLE_LIFE / 2 });
    expect(half.radius).toBeCloseTo((RIPPLE_SPEED * RIPPLE_LIFE) / 2);
    expect(half.strength).toBeCloseTo(0.2);
    expect(ringOf({ ...drop, age: RIPPLE_LIFE }).strength).toBe(0);
  });
});
