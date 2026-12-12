import { describe, expect, it } from 'vitest';
import { Spring, swing } from './spring';

/** Follows `target` for `seconds` in frames of `frame` seconds and returns each value. */
function follow(spring: Spring, target: number, seconds: number, frame = 1 / 60) {
  const values: number[] = [];
  for (let time = 0; time < seconds - 1e-9; time += frame) {
    spring.step(target, frame);
    values.push(spring.value);
  }
  return values;
}

describe('Spring', () => {
  it('reaches its target', () => {
    const spring = new Spring(10, 1);
    follow(spring, 3, 2);
    expect(spring.value).toBeCloseTo(3, 3);
  });

  it('does not swing past the target at critical damping', () => {
    expect(Math.max(...follow(new Spring(10, 1), 1, 2))).toBeLessThanOrEqual(1);
  });

  it('swings past the target when underdamped', () => {
    const highest = Math.max(...follow(new Spring(10, 0.4), 1, 2));
    expect(highest).toBeGreaterThan(1.1);
    expect(highest).toBeLessThan(1.5);
  });

  it('moves the same distance however the time is cut into frames', () => {
    const smooth = new Spring(12, 0.6);
    const choppy = new Spring(12, 0.6);
    follow(smooth, 1, 0.5, 1 / 120);
    follow(choppy, 1, 0.5, 1 / 20);
    expect(choppy.value).toBeCloseTo(smooth.value, 6);
  });

  it('settles exactly on the target, but only once it is close and slow', () => {
    const spring = new Spring(10, 1);
    follow(spring, 1, 0.1);
    expect(spring.settle(1, 0.01, 0.1)).toBe(false);
    expect(spring.value).not.toBe(1);
    follow(spring, 1, 3);
    expect(spring.settle(1, 0.01, 0.1)).toBe(true);
    expect(spring.value).toBe(1);
    expect(spring.velocity).toBe(0);
  });

  it('can start away from zero', () => {
    expect(new Spring(10, 1, 5).value).toBe(5);
  });
});

describe('a spring’s bounce', () => {
  /** How far a spring made with `damping` gets past a target of 1, at this bounce. */
  const past = (damping: number, bounce: number) => {
    const spring = new Spring(10, damping);
    let highest = 0;
    for (let time = 0; time < 3; time += 1 / 60) {
      spring.step(1, 1 / 60, bounce);
      highest = Math.max(highest, spring.value);
    }
    return highest - 1;
  };

  it('is as made at 1', () => {
    expect(swing(0.52, 1)).toBe(0.52);
    expect(past(0.52, 1)).toBeCloseTo(Math.max(...follow(new Spring(10, 0.52), 1, 3)) - 1, 9);
  });

  it('swings further the more of it there is', () => {
    expect(past(0.52, 2)).toBeGreaterThan(past(0.52, 1) * 2);
    expect(past(0.52, 0.5)).toBeLessThan(past(0.52, 1) / 2);
  });

  it('does not swing past at 0, and is no slower for it than a spring that never does', () => {
    expect(swing(0.52, 0)).toBe(1);
    expect(past(0.52, 0)).toBeLessThanOrEqual(0);
    // Never overdamped: that would creep.
    for (const bounce of [0, 0.1, 0.5, 0.9]) expect(swing(0.52, bounce)).toBeLessThanOrEqual(1);
  });

  it('changes smoothly through 1', () => {
    expect(swing(0.52, 0.999)).toBeCloseTo(swing(0.52, 1.001), 2);
  });

  it('leaves a spring that never swings alone, until it is asked for more than it had', () => {
    expect(swing(1, 0.3)).toBe(1);
    expect(swing(1, 2)).toBe(0.5);
  });
});
