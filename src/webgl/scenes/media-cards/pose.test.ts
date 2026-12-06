import { describe, expect, it } from 'vitest';
import { mediaPose } from './pose';

const flat = { leanX: 0, leanY: 0, shiftX: 0, shiftY: 0, zoom: 1 };

describe('mediaPose', () => {
  it('is the parallax alone on a flat card', () => {
    expect(mediaPose({ shift: 0.06, scale: 1.24 }, flat)).toEqual({
      shiftX: 0,
      shiftY: 0.06,
      scale: 1.24,
    });
  });

  it('is the tilt alone without parallax', () => {
    const tilt = { ...flat, shiftX: -0.01, shiftY: 0.005, zoom: 1.04 };
    expect(mediaPose({ shift: 0, scale: 1 }, tilt)).toEqual({
      shiftX: -0.01,
      shiftY: 0.005,
      scale: 1.04,
    });
  });

  it('places a point of the media where the two CSS transforms place it', () => {
    const inner = { shift: -0.08, scale: 1.24 };
    const tilt = { ...flat, shiftX: 0.012, shiftY: -0.007, zoom: 1.04 };
    const pose = mediaPose(inner, tilt);
    // A point of the media, from its centre, in frame widths and heights.
    const point = { x: 0.3, y: -0.45 };
    // `transform: translate() scale()` first, then `scale`, then `translate`.
    const css = {
      x: (point.x * tilt.zoom + tilt.shiftX) * inner.scale,
      y: (point.y * tilt.zoom + tilt.shiftY) * inner.scale + inner.shift,
    };
    expect(point.x * pose.scale + pose.shiftX).toBeCloseTo(css.x, 12);
    expect(point.y * pose.scale + pose.shiftY).toBeCloseTo(css.y, 12);
  });
});
