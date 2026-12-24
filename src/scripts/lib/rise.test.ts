import { describe, expect, it } from 'vitest';
import { DURATION } from '../../webgl/scenes/text/arrival';
import { riseAt } from './rise';

describe('riseAt', () => {
  it('starts all the way down and ends exactly in place', () => {
    expect(riseAt(-0.1, 10, 1)).toBe(10);
    expect(riseAt(0, 10, 1)).toBe(10);
    expect(riseAt(DURATION, 10, 1)).toBe(0);
    expect(riseAt(60, 10, 1)).toBe(0);
  });

  it('only ever goes up, fast and then slowly, in whole device pixels', () => {
    let last = 10;
    for (let since = 0; since <= DURATION; since += 1 / 60) {
      const below = riseAt(since, 10, 2);
      expect(below).toBeLessThanOrEqual(last);
      expect((below * 2) % 1).toBe(0);
      last = below;
    }
    expect(riseAt(DURATION / 2, 10, 2)).toBeLessThan(2);
  });
});
