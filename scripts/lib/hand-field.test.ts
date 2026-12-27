import { describe, expect, it } from 'vitest';
import { distanceTo, fieldOf, flatten, maskOf, type PenStroke } from './hand-field.ts';

/** Two lines of a pen 2 units wide: one across, and then one down through its middle. */
const ACROSS: PenStroke = { d: 'M 0,5 L 10,5', width: 2, from: 0, takes: 0.5 };
const DOWN: PenStroke = { d: 'M5 0L5 10', width: 2, from: 0.5, takes: 0.5 };

describe('a pen’s line', () => {
  it('is followed in pieces no longer than asked', () => {
    const pieces = flatten(ACROSS.d, 1);
    expect(pieces).toHaveLength(10);
    expect(pieces[0]?.slice(0, 2)).toEqual([0, 5]);
    expect(pieces.at(-1)?.slice(2)).toEqual([10, 5]);
    expect(pieces.every(([x0, y0, x1, y1]) => Math.hypot(x1 - x0, y1 - y0) <= 1 + 1e-9)).toBe(true);
  });

  it('is closed where it says so', () => {
    expect(flatten('M0 0L10 0L10 10Z', 100).at(-1)).toEqual([10, 10, 0, 0]);
  });

  it('follows a curve through its ends, with one control point or two', () => {
    const highest = (d: string) => Math.max(...flatten(d, 0.1).map(([, , , y]) => y));
    // A curve reaches three quarters of the way to two control points, half-way to one.
    expect(highest('M0 0C0 10 10 10 10 0')).toBeCloseTo(7.5, 1);
    expect(highest('M0 0Q5 10 10 0')).toBeCloseTo(5, 1);
    expect(flatten('M0 0Q5 10 10 0', 0.1).at(-1)?.slice(2)).toEqual([10, 0]);
  });

  it('is refused where it cannot be read', () => {
    expect(() => flatten('M0 0A5 5 0 0 1 10 0', 1)).toThrow(/does not read/);
  });

  it('is as far from a point as its nearest place', () => {
    expect(distanceTo([0, 0, 10, 0], 5, 3)).toBe(3);
    expect(distanceTo([0, 0, 10, 0], 13, 4)).toBe(5);
    expect(distanceTo([2, 2, 2, 2], 2, 5)).toBe(3);
  });
});

describe('the picture of the writing', () => {
  const scale = 4;
  const room = 2;
  const field = fieldOf([ACROSS, DOWN], 10, 10, room, scale, 0.05);
  const at = (values: Float32Array, x: number, y: number) =>
    values[Math.floor((y + room) * scale) * field.width + Math.floor((x + room) * scale)] ?? NaN;

  it('has the drawing with its room around it', () => {
    expect([field.width, field.height]).toEqual([56, 56]);
    expect(field.distances).toHaveLength(56 * 56);
  });

  it('says how far each place is from the edge of the ink, inside and out', () => {
    expect(at(field.distances, 2, 5)).toBeCloseTo(0.9, 1);
    expect(at(field.distances, 2, 7.1)).toBeCloseTo(-1.1, 1);
    // The lines are one drawing: where they cross there is no edge.
    expect(at(field.distances, 5.1, 5.1)).toBeGreaterThan(0.8);
  });

  it('and when the round pen first touches it', () => {
    // On the first line: half its width before the pen is there.
    expect(at(field.times, 8.1, 5)).toBeCloseTo(((8.1 - 1) / 10) * 0.5, 1);
    // At its side, later than in its middle.
    expect(at(field.times, 8.1, 5.8)).toBeGreaterThan(at(field.times, 8.1, 5.1));
    // On the second, but for where it crosses the first.
    expect(at(field.times, 5.1, 9)).toBeGreaterThan(0.85);
    expect(at(field.times, 5.1, 5.1)).toBeLessThan(0.3);
    for (const time of field.times) {
      expect(time).toBeGreaterThanOrEqual(0);
      expect(time).toBeLessThanOrEqual(1);
    }
  });
});

describe('the mask', () => {
  it('is the lines as the pen draws them, for CSS', () => {
    const mask = maskOf([ACROSS, DOWN], 10, 10);
    expect(mask).toMatch(/^url\("data:image\/svg\+xml,%3Csvg /);
    expect(mask).toContain("viewBox='0 0 10 10'");
    expect(mask).toContain("stroke-linecap='round'");
    expect(mask).toContain("%3Cpath d='M 0,5 L 10,5' stroke-width='2'/%3E");
    expect(mask).not.toMatch(/[<>#]/);
  });
});
