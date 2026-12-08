import { describe, expect, it } from 'vitest';
import { ECHO, echo, isKeepsake, keepsake, tightened } from './heart-beat';

const square = [
  { x: 10, y: 20 },
  { x: 50, y: 20 },
  { x: 50, y: 40 },
  { x: 10, y: 40 },
];

describe('echo', () => {
  it('starts on the heart and ends at its reach, gone', () => {
    expect(echo(0, 8)).toEqual({ scale: 1, alpha: ECHO.alpha, width: ECHO.width });
    expect(echo(ECHO.takes, 8)).toBeUndefined();
    expect(echo(-0.1, 8)).toBeUndefined();
  });

  it('leaves fast and slows, fading and thinning all the way', () => {
    const early = echo(ECHO.takes * 0.25, 9);
    const late = echo(ECHO.takes * 0.75, 9);
    expect(early && late).toBeDefined();
    if (!early || !late) return;
    expect(early.scale - 1).toBeGreaterThan(9 - late.scale);
    expect(late.scale).toBeLessThan(9);
    expect(late.alpha).toBeLessThan(early.alpha);
    expect(late.width).toBeLessThan(early.width);
  });
});

describe('tightened', () => {
  it('takes each point part of the way to its counterpart', () => {
    const ideal = square.map((point) => ({ x: point.x + 10, y: point.y - 20 }));
    expect(tightened(square, ideal, 0)).toEqual(square);
    expect(tightened(square, ideal, 1)).toEqual(ideal);
    expect(tightened(square, ideal, 0.5)[0]).toEqual({ x: 15, y: 10 });
  });
});

describe('keepsake', () => {
  it('fits the outline in a box of 100 from its middle, keeping its proportion', () => {
    expect(keepsake(square)).toBe('M0 25L100 25L100 75L0 75Z');
  });

  it('keeps no more points than asked', () => {
    const ring = Array.from({ length: 128 }, (_, index) => ({
      x: Math.cos((index * Math.PI) / 64),
      y: Math.sin((index * Math.PI) / 64),
    }));
    expect(keepsake(ring).match(/[ML]/g)).toHaveLength(32);
    expect(isKeepsake(keepsake(ring))).toBe(true);
  });

  it('is told from anything else that may be found in storage', () => {
    expect(isKeepsake(null)).toBe(false);
    expect(isKeepsake('')).toBe(false);
    expect(isKeepsake('M0 0L1 1Z')).toBe(false);
    expect(isKeepsake(`${keepsake(square)}"><script>`)).toBe(false);
  });
});
