import { describe, expect, it } from 'vitest';
import { coverCrop, fitCrop, panned, plain, withZoom, zoomOf } from './crop.ts';
import type { Box } from './geometry.ts';

/** The proportions of the part of the picture a crop shows. */
const shown = (crop: Box, picture: number) => (crop[2] * picture) / crop[3];

describe('a crop', () => {
  it('by itself shows the middle of the picture, as much as fits the frame', () => {
    expect(coverCrop(2, 2)).toEqual([0, 0, 100, 100]);
    expect(coverCrop(1, 2)).toEqual([25, 0, 50, 100]);
    expect(coverCrop(4, 2)).toEqual([0, 25, 100, 50]);
  });

  it('always has the frame’s proportions, so the picture is never stretched', () => {
    const crops = [
      coverCrop(1.5, 0.7),
      fitCrop([10, 20, 30, 40], 1.2, 1.9),
      withZoom([10, 20, 30, 40], 2.5, 0.8, 1.9),
      withZoom(undefined, 3, 2.4, 0.5),
      panned(fitCrop([10, 20, 30, 40], 1.2, 1.9), 0.3, -0.2),
    ];
    const frames = [1.5, 1.2, 0.8, 2.4, 1.2];
    const pictures = [0.7, 1.9, 1.9, 0.5, 1.9];
    crops.forEach((crop, at) => {
      expect(shown(crop, pictures[at] ?? 1)).toBeCloseTo(frames[at] ?? 1, 2);
      expect(crop[0]).toBeGreaterThanOrEqual(0);
      expect(crop[1]).toBeGreaterThanOrEqual(0);
      expect(crop[0] + crop[2]).toBeLessThanOrEqual(100.001);
      expect(crop[1] + crop[3]).toBeLessThanOrEqual(100.001);
    });
  });

  it('keeps its middle and its width when the frame changes shape', () => {
    const fitted = fitCrop([40, 40, 20, 20], 2, 1);
    expect(fitted).toEqual([40, 45, 20, 10]);
    // Wider than the picture can give at that shape: as wide as it gets.
    expect(fitCrop([0, 0, 100, 50], 1, 2)).toEqual([25, 0, 50, 100]);
  });

  it('zooms about its middle, and tells its zoom', () => {
    const twice = withZoom(undefined, 2, 1, 1);
    expect(twice).toEqual([25, 25, 50, 50]);
    expect(zoomOf(twice, 1, 1)).toBe(2);
    expect(zoomOf(undefined, 1, 1)).toBe(1);
    expect(withZoom(twice, 1, 1, 1)).toEqual([0, 0, 100, 100]);
    expect(withZoom(twice, 0.2, 1, 1)).toEqual([0, 0, 100, 100]);
  });

  it('pans with the picture, and stops at its edges', () => {
    const crop: Box = [25, 25, 50, 50];
    expect(panned(crop, 0.1, 0)).toEqual([20, 25, 50, 50]);
    expect(panned(crop, -0.1, 0.2)).toEqual([30, 15, 50, 50]);
    expect(panned(crop, 5, -5)).toEqual([0, 50, 50, 50]);
  });

  it('is not worth keeping when it is what the frame shows anyway', () => {
    expect(plain([25, 0, 50, 100], 1, 2)).toBe(true);
    expect(plain([20, 0, 50, 100], 1, 2)).toBe(false);
  });
});
