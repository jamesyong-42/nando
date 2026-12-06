import { describe, expect, it } from 'vitest';
import { INNER_TRAVEL, innerProgress, innerStyle, readInner } from './inner-parallax';

/** A stand-in for a card element: readInner only reads inline custom properties. */
function cardWith(style: Record<string, string>) {
  return { style: { getPropertyValue: (name: string) => style[name] ?? '' } } as HTMLElement;
}

describe('innerProgress', () => {
  it('runs from −1 as a frame enters to 1 as it leaves', () => {
    expect(innerProgress(900, 600, 900)).toBe(-1); // top edge at the bottom of the viewport
    expect(innerProgress(150, 600, 900)).toBe(0); // centred
    expect(innerProgress(-600, 600, 900)).toBe(1); // bottom edge at the top
  });

  it('clamps outside the viewport', () => {
    expect(innerProgress(5000, 600, 900)).toBe(-1);
    expect(innerProgress(-5000, 600, 900)).toBe(1);
  });
});

describe('innerStyle', () => {
  it('keeps the media covering its frame at every position', () => {
    for (const progress of [-1, -0.5, 0, 0.5, 1]) {
      const { shift, scale } = readInner(cardWith(innerStyle(progress)));
      // The media box, scaled about its centre and then moved, in frame heights.
      expect(0.5 - scale / 2 + shift).toBeLessThanOrEqual(1e-9);
      expect(0.5 + scale / 2 + shift).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });

  it('lags behind its frame: high as it enters, low as it leaves', () => {
    expect(innerStyle(-1)['--inner-shift']).toBe('0 -18.000%');
    expect(innerStyle(1)['--inner-shift']).toBe('0 18.000%');
    expect(readInner(cardWith(innerStyle(1))).shift).toBeCloseTo(INNER_TRAVEL);
  });
});

describe('readInner', () => {
  it('reads back what innerStyle wrote', () => {
    expect(readInner(cardWith(innerStyle(0.5, 0.08)))).toEqual({ shift: 0.04, scale: 1.16 });
  });

  it('is no shift at scale 1 while the effect is off', () => {
    expect(readInner(cardWith({}))).toEqual({ shift: 0, scale: 1 });
  });
});
