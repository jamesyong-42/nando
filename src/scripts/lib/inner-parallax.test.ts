import { describe, expect, it } from 'vitest';
import {
  INNER,
  LATE,
  innerAt,
  innerShift,
  innerSpeed,
  innerStyle,
  lateBy,
  readInner,
} from './inner-parallax';

/** A stand-in for a card element: readInner only reads inline custom properties. */
function cardWith(style: Record<string, string>) {
  return { style: { getPropertyValue: (name: string) => style[name] ?? '' } } as HTMLElement;
}

/**
 * How far the media reaches past the part of its frame that is in the window, in px:
 * the lesser of the two ends. Negative if a bare strip shows.
 */
function cover(
  top: number,
  height: number,
  viewportHeight: number,
  late = 0,
  gone = 0,
  inner = INNER,
) {
  // The drift is worked out for where the frame was; it is painted `gone` further on.
  const shift = innerShift(top, height, viewportHeight, late, inner);
  top += gone;
  const middle = top + height / 2 + shift * height;
  const mediaTop = middle - (inner.scale * height) / 2;
  const mediaBottom = middle + (inner.scale * height) / 2;
  const seenTop = Math.max(top, 0);
  const seenBottom = Math.min(top + height, viewportHeight);
  return Math.min(seenTop - mediaTop, mediaBottom - seenBottom);
}

describe('innerShift', () => {
  it('is nothing in the middle of the window, high below it and low above', () => {
    expect(innerShift(150, 600, 900)).toBe(0);
    expect(innerShift(400, 600, 900)).toBeLessThan(0);
    expect(innerShift(-100, 600, 900)).toBeGreaterThan(0);
    expect(innerShift(-100, 600, 900)).toBeCloseTo(-innerShift(400, 600, 900));
  });

  it('moves the media at a share of the speed of the scroll', () => {
    // A frame taller than the window: 100 px of scrolling, in frame heights.
    const moved = innerShift(-100, 1000, 900) - innerShift(0, 1000, 900);
    expect(moved * 1000).toBeCloseTo(INNER.speed * 100);
  });

  it('stops once the frame is outside the window', () => {
    expect(innerShift(5000, 600, 900)).toBe(innerShift(900, 600, 900));
    expect(innerShift(-5000, 600, 900)).toBe(innerShift(-600, 600, 900));
  });

  it('is nothing for a frame or a window without a height', () => {
    expect(innerShift(100, 0, 900)).toBe(0);
    expect(innerShift(100, 600, 0)).toBe(0);
  });

  it('covers the part of a frame that is in the window, with room to spare', () => {
    for (const viewportHeight of [500, 720, 844, 900, 1400]) {
      for (const height of [120, 300, 585, 752, 899, 900, 1000, 1800]) {
        const over = (INNER.scale - 1) * height;
        for (let top = -height; top <= viewportHeight; top += 7) {
          // Half of what a frame shorter than the window overhangs by is spare, at each
          // end a half of that; a taller frame has more.
          expect(cover(top, height, viewportHeight)).toBeGreaterThanOrEqual(
            (INNER.spare * over) / 2 - 1e-6,
          );
        }
      }
    }
  });

  it('still covers it when the frame is painted somewhere else, as far as it was told', () => {
    for (const viewportHeight of [720, 844, 1400]) {
      for (const height of [300, 585, 752, 1000]) {
        for (const late of [40, 150, 400, 2000]) {
          for (let top = -height - late; top <= viewportHeight + late; top += 11) {
            for (const gone of [-late, -late / 2, 0, late / 3, late]) {
              expect(cover(top, height, viewportHeight, late, gone)).toBeGreaterThanOrEqual(
                1 - 1e-6,
              );
            }
          }
        }
      }
    }
  });

  it('is the same at rest as with a little lateness: the spare room takes that up', () => {
    for (let top = -752; top <= 810; top += 13) {
      expect(innerShift(top, 752, 810, 150)).toBe(innerShift(top, 752, 810));
    }
  });

  it('never lets the media show its edge, however late', () => {
    for (let top = -900; top <= 900; top += 50) {
      const shift = innerShift(top, 600, 900, 1e6);
      // A pixel short of its overhang.
      expect(Math.abs(shift) * 600).toBeLessThanOrEqual(((INNER.scale - 1) / 2) * 600 - 1 + 1e-9);
    }
  });

  it('leaves bare what is outside the window', () => {
    // A tall card coming in at the bottom: its media is further up than covers its foot.
    const { shift, scale } = readInner(cardWith(innerStyle(innerShift(700, 752, 810))));
    expect(0.5 + scale / 2 + shift).toBeLessThan(1);
  });
});

describe('innerAt', () => {
  it('is the drift as designed at 1', () => {
    expect(innerAt(1)).toEqual(INNER);
  });

  it('is that share of the speed and of the media’s extra size', () => {
    expect(innerAt(0.5)).toMatchObject({
      speed: INNER.speed / 2,
      scale: 1 + (INNER.scale - 1) / 2,
    });
    expect(innerAt(1.5).speed).toBeCloseTo(INNER.speed * 1.5);
    expect(innerAt(1.5).scale).toBeCloseTo(1 + (INNER.scale - 1) * 1.5);
  });

  it('leaves the media its frame’s size, and still, at none', () => {
    const none = innerAt(0);
    expect(none.scale).toBe(1);
    for (const top of [-700, -100, 0, 150, 500, 900]) {
      expect(innerShift(top, 600, 900, 40, none)).toBeCloseTo(0);
    }
  });

  it('covers the part of a frame that is in the window at any strength, however late', () => {
    for (const strength of [0.25, 0.5, 1, 1.25, 1.5]) {
      const inner = innerAt(strength);
      for (const [height, viewportHeight] of [
        [752, 810],
        [585, 844],
        [300, 900],
      ] as const) {
        for (let top = -height; top <= viewportHeight; top += 13) {
          for (const late of [0, 60, 400]) {
            expect(cover(top, height, viewportHeight, late, 0, inner)).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });
});

describe('innerSpeed', () => {
  it('is the full speed for a frame as tall as the window or taller', () => {
    expect(innerSpeed(900, 900)).toBe(INNER.speed);
    expect(innerSpeed(1500, 900)).toBe(INNER.speed);
    expect(innerSpeed(752, 810)).toBe(INNER.speed);
  });

  it('is slower for a frame much shorter than the window', () => {
    expect(innerSpeed(300, 900)).toBeCloseTo((0.5 * 0.3 * 300) / 600);
    expect(innerSpeed(120, 900)).toBeLessThan(innerSpeed(300, 900));
  });
});

describe('lateBy', () => {
  it('is some frames of the scroll, up or down', () => {
    expect(lateBy(0, 40, 16)).toBe(40 * LATE.frames);
    expect(lateBy(0, -40, 16)).toBe(40 * LATE.frames);
  });

  it('fades once the scroll slows, and is nothing at rest', () => {
    expect(lateBy(300, 0, LATE.fades)).toBeCloseTo(300 / Math.E);
    expect(lateBy(300, 10, LATE.fades)).toBeCloseTo(300 / Math.E);
    expect(lateBy(300, 0, 5000)).toBeLessThan(1e-9);
    expect(lateBy(0, 0, 16)).toBe(0);
  });

  it('keeps what it had on a first frame', () => {
    expect(lateBy(120, 0, 0)).toBe(120);
  });
});

describe('innerStyle', () => {
  it('writes the shift in hundredths of the frame height, and the scale', () => {
    expect(innerStyle(0.125)).toEqual({ '--inner-shift': '0 12.500%', '--inner-scale': '1.300' });
    expect(innerStyle(-0.3)['--inner-shift']).toBe('0 -30.000%');
  });
});

describe('readInner', () => {
  it('reads back what innerStyle wrote', () => {
    expect(readInner(cardWith(innerStyle(0.04, 1.16)))).toEqual({ shift: 0.04, scale: 1.16 });
  });

  it('is no shift at scale 1 while the effect is off', () => {
    expect(readInner(cardWith({}))).toEqual({ shift: 0, scale: 1 });
  });
});
