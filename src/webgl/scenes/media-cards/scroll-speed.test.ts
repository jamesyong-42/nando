import { describe, expect, it } from 'vitest';
import { ScrollSpeed } from './scroll-speed';

/** Scrolls at `speed` px/s for `seconds`, in frames of `frame` seconds. */
function scroll(tracker: ScrollSpeed, speed: number, seconds: number, frame = 1 / 60) {
  const values: number[] = [];
  for (let time = 0; time < seconds - 1e-9; time += frame) {
    tracker.step(speed * frame, frame);
    values.push(tracker.value);
  }
  return values;
}

describe('ScrollSpeed', () => {
  it('starts at rest', () => {
    const tracker = new ScrollSpeed();
    expect(tracker.settled).toBe(true);
    expect(tracker.amount).toBe(0);
  });

  it('follows a steady scroll', () => {
    const tracker = new ScrollSpeed();
    scroll(tracker, 1000, 1.5);
    expect(tracker.value).toBeCloseTo(1000, 0);
    expect(tracker.amount).toBeCloseTo(0.4, 2);
    expect(tracker.settled).toBe(false);
  });

  it('eases in instead of jumping', () => {
    const tracker = new ScrollSpeed();
    const [first = 0] = scroll(tracker, 1000, 1 / 60);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(200);
  });

  it('swings a little past zero when scrolling stops, then rests exactly', () => {
    const tracker = new ScrollSpeed();
    scroll(tracker, 1000, 1.5);
    const after = scroll(tracker, 0, 2);
    const lowest = Math.min(...after);
    expect(lowest).toBeLessThan(0);
    expect(lowest).toBeGreaterThan(-150);
    expect(tracker.settled).toBe(true);
    expect(tracker.value).toBe(0);
  });

  it('comes to rest within a second', () => {
    const tracker = new ScrollSpeed();
    scroll(tracker, 2500, 1);
    scroll(tracker, 0, 1);
    expect(tracker.settled).toBe(true);
  });

  it('measures both directions and never exceeds full speed', () => {
    const tracker = new ScrollSpeed();
    scroll(tracker, -9000, 1);
    expect(tracker.amount).toBe(-1);
  });

  it('gives the same result at 30 and 120 frames per second', () => {
    const slow = new ScrollSpeed();
    const fast = new ScrollSpeed();
    scroll(slow, 1200, 0.3, 1 / 30);
    scroll(fast, 1200, 0.3, 1 / 120);
    expect(slow.value).toBeCloseTo(fast.value, 0);
  });

  it('ignores frames without time', () => {
    const tracker = new ScrollSpeed();
    tracker.step(500, 0);
    expect(tracker.settled).toBe(true);
  });
});
