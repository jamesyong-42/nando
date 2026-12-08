import { describe, expect, it } from 'vitest';
import { motionProgress, motionStyle, parseMotion } from './scroll-motion';

const view = { elementTop: 2000, scrollY: 0, viewportHeight: 800, scale: 1 };

describe('motionProgress', () => {
  it('stays at 0 until the element is a viewport below the fold', () => {
    expect(motionProgress({ y: -200 }, { ...view, scrollY: 1200 })).toBe(0);
  });

  it('eases from 0 to 1 over extent / speed of scrolling', () => {
    // Travel starts at 2000 - 800 = 1200 and lasts 200 / 0.5 = 400px of scrolling.
    const motion = { y: -200, speed: 0.5 };
    expect(motionProgress(motion, { ...view, scrollY: 1400 })).toBe(0.5);
    expect(motionProgress(motion, { ...view, scrollY: 1600 })).toBe(1);
    expect(motionProgress(motion, { ...view, scrollY: 5000 })).toBe(1);
  });

  it('starts earlier when offset is set', () => {
    expect(motionProgress({ y: -200, offset: 400 }, { ...view, scrollY: 1000 })).toBeGreaterThan(0);
  });

  it('uses a minimum travel of 100 canvas units', () => {
    const progress = motionProgress({ y: 10, speed: 1 }, { ...view, scrollY: 1250 });
    expect(progress).toBe(0.5);
  });
});

describe('motionStyle', () => {
  it('interpolates translation, scale and rotation', () => {
    expect(motionStyle({ x: 100, y: -200, scale: 150, rotate: 10 }, 2, 0.5)).toEqual({
      '--move-x': '100px',
      '--move-y': '-200px',
      '--scale': '1.25',
      '--rotate': '5deg',
    });
  });

  it('moves in whole device pixels', () => {
    // A third of the way along 100 units, at 1.4 px a unit: 46.67 px.
    const moved = (ratio: number) => motionStyle({ y: 100 }, 1.4, 1 / 3, ratio)['--move-y'];
    expect(moved(1)).toBe('47px');
    expect(moved(2)).toBe('46.5px');
  });
});

describe('parseMotion', () => {
  it('reads the data-motion attribute written by the templates', () => {
    expect(parseMotion('{"y":-624,"speed":0.2}')).toEqual({ y: -624, speed: 0.2 });
  });

  it('rejects anything that is not motion', () => {
    expect(parseMotion(undefined)).toBeUndefined();
    expect(parseMotion('[1,2]')).toBeUndefined();
    expect(parseMotion('{"y":"-624"}')).toBeUndefined();
    expect(parseMotion('{"z":1}')).toBeUndefined();
  });
});
