import { describe, expect, it } from 'vitest';
import { coverFit } from './cover';

describe('coverFit', () => {
  it('shows all of a picture with the frame’s shape', () => {
    expect(coverFit(0.5, 0.5)).toEqual({ x: 1, y: 1 });
  });

  it('crops the sides of a picture that is wider than its frame', () => {
    // A 16:9 film in a 315 × 540 card shows about a third of its width.
    const fit = coverFit(315 / 540, 16 / 9);
    expect(fit.y).toBe(1);
    expect(fit.x).toBeCloseTo(0.328, 3);
  });

  it('crops the top and bottom of a picture that is taller than its frame', () => {
    expect(coverFit(1, 0.5)).toEqual({ x: 1, y: 0.5 });
  });

  it('falls back to the whole picture while sizes are unknown', () => {
    expect(coverFit(0, 1)).toEqual({ x: 1, y: 1 });
    expect(coverFit(1, Number.NaN)).toEqual({ x: 1, y: 1 });
  });
});
