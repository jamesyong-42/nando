import { describe, expect, it } from 'vitest';
import { snapToPixels } from './pixels';

// Expected values were measured in Chrome with a native device scale factor
// (--force-device-scale-factor), which is how Retina and scaled Windows displays render.
describe('snapToPixels', () => {
  it('keeps boxes that already sit on whole pixels', () => {
    expect(snapToPixels(100, 1, 2)).toEqual({ start: 200, length: 2 });
    expect(snapToPixels(10, 5, 1)).toEqual({ start: 10, length: 5 });
  });

  it('rounds both edges to the nearest device pixel', () => {
    // The intro canvas at 1920 × 1080: 1225.516 CSS px tall, shown in 1226 rows.
    expect(snapToPixels(0, 1225.516, 1)).toEqual({ start: 0, length: 1226 });
    // A rule at 1470 × 956, 2×: rows 257–258. Its bottom edge falls exactly on 258.5.
    expect(snapToPixels(128.5390625, 0.7109375, 2)).toEqual({ start: 257, length: 2 });
    // A rule at 1280 × 720, 1.25×: row 140.
    expect(snapToPixels(111.925, 0.6125, 1.25)).toEqual({ start: 140, length: 1 });
  });

  it('never lets a hairline disappear', () => {
    // A rule at 1440 × 900, 1× and 2×: 0.69 CSS px, painted one device pixel thick.
    expect(snapToPixels(125.922, 0.688, 1)).toEqual({ start: 126, length: 1 });
    expect(snapToPixels(125.922, 0.695, 2)).toEqual({ start: 252, length: 1 });
    expect(snapToPixels(10.6, 0.3, 1)).toEqual({ start: 11, length: 1 });
  });

  it('keeps empty boxes empty', () => {
    expect(snapToPixels(3.7, 0, 2)).toEqual({ start: 7, length: 0 });
  });
});
