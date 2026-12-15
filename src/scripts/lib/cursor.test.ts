import { describe, expect, it } from 'vitest';
import {
  dabStrength,
  grainShift,
  RING,
  ringRadius,
  ringStretch,
  seedNoise,
  strokeTo,
  TRAIL,
  type Dab,
} from './cursor';

const at = (x: number, y: number, time: number): Dab => ({ x, y, time, width: 3, seed: 1 });

describe('the trail', () => {
  it('starts a line where the pen comes down', () => {
    expect(strokeTo(undefined, 40, 50, 1000, () => 0.25)).toEqual([
      { x: 40, y: 50, time: 1000, width: 3, seed: 25, starts: true },
    ]);
  });

  it('adds one dab for a move of a step or less, at its full width', () => {
    const dabs = strokeTo(at(10, 10, 0), 14, 10, 16, () => 0.5);
    expect(dabs).toEqual([{ x: 14, y: 10, time: 16, width: 3, seed: 50 }]);
  });

  it('fills a longer move with a dab every step, their times spread over it', () => {
    // 40 pixels in 20 ms: ten dabs, four pixels and two milliseconds apart.
    const dabs = strokeTo(at(100, 200, 1000), 140, 200, 1020);
    expect(dabs).toHaveLength(10);
    expect(dabs[0]).toMatchObject({ x: 104, y: 200, time: 1002 });
    expect(dabs.at(-1)).toMatchObject({ x: 140, y: 200, time: 1020 });
    // A stroke with its dabs four pixels apart is 0.4 pixels thinner.
    for (const dab of dabs) expect(dab.width).toBeCloseTo(2.6);
    expect(dabs.some((dab) => dab.starts)).toBe(false);
  });

  it('thins a stroke by its dabs’ distance, which is never more than a step', () => {
    // 9 pixels: three dabs, three pixels apart.
    const dabs = strokeTo(at(0, 0, 0), 9, 0, 10);
    expect(dabs).toHaveLength(3);
    expect(dabs[0]?.width).toBeCloseTo(3 - 3 * TRAIL.thins);
    expect(dabs[0]?.width).toBeGreaterThanOrEqual(TRAIL.width * TRAIL.thinnest);
  });

  it('gives every dab a seed of its own, from 0 to 100', () => {
    let next = 0;
    const dabs = strokeTo(at(0, 0, 0), 20, 0, 10, () => (next += 0.1));
    expect(dabs.map((dab) => Math.round(dab.seed))).toEqual([10, 20, 30, 40, 50]);
  });

  it('fades over two seconds, evenly', () => {
    const dab = at(0, 0, 5000);
    expect(dabStrength(dab, 5000)).toBe(1);
    expect(dabStrength(dab, 6000)).toBeCloseTo(0.5);
    expect(dabStrength(dab, 7000)).toBe(0);
    expect(dabStrength(dab, 9000)).toBe(0);
    // A dab newer than the frame's clock is not stronger than new.
    expect(dabStrength(dab, 4990)).toBe(1);
  });
});

describe('the grain', () => {
  it('is the original’s noise: the same number for the same seed, from 0 to 1', () => {
    expect(seedNoise(12.5)).toBe(seedNoise(12.5));
    expect(seedNoise(1)).toBeCloseTo(Math.sin(1) * 10000 - Math.floor(Math.sin(1) * 10000));
    for (const seed of [0, 0.3, 7, 42.42, 99.9]) {
      expect(seedNoise(seed)).toBeGreaterThanOrEqual(0);
      expect(seedNoise(seed)).toBeLessThan(1);
    }
  });

  it('lies within five pixels of the line', () => {
    for (let seed = 0; seed < 100; seed += 0.37) {
      expect(Math.abs(grainShift(seed))).toBeLessThanOrEqual(TRAIL.rough / 2);
    }
    expect(grainShift(3)).toBeCloseTo((seedNoise(3) - 0.5) * 10);
  });
});

describe('the ring', () => {
  it('is 20 pixels in radius at rest and at most 34 at speed', () => {
    expect(ringRadius(0)).toBe(RING.radius);
    expect(ringRadius(10)).toBeCloseTo(24);
    expect(ringRadius(35)).toBe(34);
    expect(ringRadius(500)).toBe(34);
  });

  it('is round while the pointer hardly moves', () => {
    expect(ringStretch(0, 0)).toBeUndefined();
    expect(ringStretch(0.3, 0.4)).toBeUndefined();
  });

  it('is drawn out along the pointer’s way, and as much narrower across it', () => {
    const drawn = ringStretch(10, 0);
    expect(drawn?.along).toBeCloseTo(1.15);
    expect((drawn?.along ?? 0) * (drawn?.across ?? 0)).toBeCloseTo(1);
    expect(drawn?.angle).toBeCloseTo(0);
    expect(ringStretch(0, 8)?.angle).toBeCloseTo(90);
    expect(ringStretch(-5, 0)?.angle).toBeCloseTo(180);
    // No further than a third and a little.
    expect(ringStretch(300, 400)?.along).toBe(1 + RING.stretch);
  });
});
