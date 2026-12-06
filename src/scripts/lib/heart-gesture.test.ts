import { describe, expect, it } from 'vitest';
import { isHeart, type Point } from './heart-gesture';

/** The classic parametric heart, in screen coordinates (y grows downwards). */
function heart(scale: number, from = 0, to = 2 * Math.PI, steps = 120): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / steps;
    return {
      x: 400 + scale * 16 * Math.sin(t) ** 3,
      y:
        300 -
        scale * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
      time: i * 8,
    };
  });
}

function circle(radius: number, steps = 120): Point[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = (2 * Math.PI * i) / steps;
    return { x: 400 + radius * Math.cos(t), y: 300 + radius * Math.sin(t), time: i * 8 };
  });
}

describe('isHeart', () => {
  it('recognises a heart drawn with the mouse', () => {
    expect(isHeart(heart(10))).toBe(true);
  });

  it('ignores hearts smaller than 100px', () => {
    expect(isHeart(heart(2))).toBe(false);
  });

  it('ignores open strokes', () => {
    expect(isHeart(heart(10, 0, Math.PI))).toBe(false);
  });

  it('ignores circles, which have no cleft', () => {
    expect(isHeart(circle(150))).toBe(false);
  });

  it('needs enough points to judge the shape', () => {
    expect(isHeart(heart(10).slice(0, 10))).toBe(false);
    expect(isHeart([])).toBe(false);
  });
});
