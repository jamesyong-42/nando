import { describe, expect, it } from 'vitest';
import { magnification, MAGNIFY, spread } from './loupe';

describe('the loupe', () => {
  it('draws its middle larger and leaves its edge alone', () => {
    expect(magnification(0, 100, 1)).toBeCloseTo(1 + MAGNIFY);
    expect(magnification(100, 100, 1)).toBe(1);
    expect(magnification(250, 100, 1)).toBe(1);
    expect(spread(100, 100, 1)).toBe(1);
  });

  it('does nothing at no strength, and less at half', () => {
    expect(magnification(0, 100, 0)).toBe(1);
    expect(spread(20, 100, 0)).toBe(1);
    expect(magnification(0, 100, 0.5)).toBeCloseTo(1 + MAGNIFY / 2);
  });

  it('never moves one thing past another', () => {
    let last = 0;
    for (let distance = 1; distance <= 100; distance++) {
      const drawn = distance * spread(distance, 100, 1);
      expect(drawn).toBeGreaterThan(last);
      last = drawn;
    }
  });

  it('magnifies by the rate at which it spreads things apart, so nothing overlaps', () => {
    for (const distance of [5, 20, 40, 60, 80, 95]) {
      const step = 0.01;
      const rate =
        ((distance + step) * spread(distance + step, 100, 1) -
          (distance - step) * spread(distance - step, 100, 1)) /
        (2 * step);
      expect(magnification(distance, 100, 1)).toBeCloseTo(rate, 3);
    }
  });

  it('shrinks what lies around the middle only a little', () => {
    for (let distance = 0; distance <= 100; distance++) {
      expect(magnification(distance, 100, 1)).toBeGreaterThan(0.9);
    }
  });

  it('copes with no reach', () => {
    expect(magnification(0, 0, 1)).toBe(1);
    expect(spread(0, 0, 1)).toBe(1);
  });
});
