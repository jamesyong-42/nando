import { describe, expect, it } from 'vitest';
import { parsePhoneMotion, phoneProgress, phoneStyle } from './phone-motion';

/** The window the original was measured in: 390 px wide (320 units), 664 px high. */
const SCALE = 390 / 320;
const HEIGHT = 664;
/** A panel far down a long page, `since` px of scrolling after its top met the window's bottom. */
const at = (since: number) => ({
  elementTop: 5000,
  scrollY: 5000 - HEIGHT + since,
  viewportHeight: HEIGHT,
  scale: SCALE,
});

describe('phoneProgress, against the original', () => {
  it('waits until the panel reaches the window', () => {
    expect(phoneProgress({ x: -170, speed: 0.5 }, at(-80))).toBe(0);
    expect(phoneProgress({ x: -170, speed: 0.5 }, at(0))).toBe(0);
  });

  it('a clip that comes in 170 units sideways at speed 0.5 is in after about 415 px', () => {
    const clip = { x: -170, speed: 0.5 };
    // Measured: 96.6 of its 207.2 px at 200 px of scrolling, all of it by 440.
    expect(phoneProgress(clip, at(200)) * 207.2).toBeCloseTo(96.6, -1);
    expect(phoneProgress(clip, at(400))).toBeGreaterThan(0.99);
    expect(phoneProgress(clip, at(440))).toBe(1);
  });

  it('a picture that rises 60 units at speed 0.2 has risen after about 370 px', () => {
    const picture = { y: -60, speed: 0.2 };
    // Measured: 28.0 px at 160, 56.2 at 240, 71.0 at 320, its whole 73.1 by 400.
    expect(phoneProgress(picture, at(160)) * 73.1).toBeCloseTo(28, -1);
    expect(phoneProgress(picture, at(240)) * 73.1).toBeCloseTo(56.2, -1);
    expect(phoneProgress(picture, at(400))).toBe(1);
  });

  it('a picture that only shrinks takes about 300 units of scrolling at speed 1', () => {
    // Measured: speed 0.8, done between 420 and 470 px; half-way near 230.
    expect(phoneProgress({ scale: 75, speed: 0.8 }, at(230))).toBeCloseTo(0.5, 1);
    expect(phoneProgress({ scale: 75, speed: 0.8 }, at(420))).toBeLessThan(1);
    expect(phoneProgress({ scale: 75, speed: 0.8 }, at(490))).toBe(1);
    // Measured: speed 0.2, still shrinking 1560 px on.
    expect(phoneProgress({ scale: 40, speed: 0.2 }, at(1560))).toBeLessThan(1);
  });

  it('a move sets the pace of a change of size that goes with it', () => {
    // Measured: 63 units sideways, 35 up and a fifth larger at speed 0.5, all done by 220 px.
    const step = { x: 63, y: -35, scale: 120, speed: 0.5 };
    expect(phoneProgress(step, at(120))).toBeGreaterThan(0.5);
    expect(phoneProgress(step, at(220))).toBe(1);
  });

  it('starts later by a positive offset, and earlier by a negative one', () => {
    // Measured: offset 135 units (165 px): untouched at 160 px, done between 520 and 580.
    const poster = { scale: 80, fromScale: 120, speed: 1, offset: 135 };
    expect(phoneProgress(poster, at(160))).toBe(0);
    expect(phoneProgress(poster, at(348))).toBeCloseTo(0.5, 1);
    expect(phoneProgress(poster, at(520))).toBeGreaterThan(0.98);
    expect(phoneProgress(poster, at(580))).toBe(1);
    // Measured: offset -110, under way before the panel shows.
    expect(phoneProgress({ x: -815, speed: 0.3, offset: -110 }, at(-80))).toBeGreaterThan(0);
  });

  it('starts at the top of the page for a panel in the first window', () => {
    const view = { elementTop: 300, scrollY: 0, viewportHeight: HEIGHT, scale: SCALE };
    expect(phoneProgress({ y: -60, speed: 0.2 }, view)).toBe(0);
    expect(phoneProgress({ y: -60, speed: 0.2 }, { ...view, scrollY: 100 })).toBeGreaterThan(0);
  });
});

describe('phoneStyle', () => {
  it('moves in whole device pixels, by the canvas units the panel names', () => {
    expect(phoneStyle({ x: -170 }, SCALE, 1, 2)['--move-x']).toBe('-207px');
    expect(phoneStyle({ x: -170 }, SCALE, 0.5, 2)['--move-x']).toBe('-103.5px');
    expect(phoneStyle({ y: -60 }, SCALE, 1, 1)['--move-y']).toBe('-73px');
  });

  it('runs the size and the angle from where the panel starts', () => {
    // Measured before its travel: 1.198 times its size, turned 3 degrees; after it, 0.8 and none.
    const poster = { scale: 80, fromScale: 120, fromRotate: -3 };
    expect(phoneStyle(poster, SCALE, 0)).toMatchObject({ '--scale': '1.2', '--rotate': '-3deg' });
    expect(phoneStyle(poster, SCALE, 0.5)).toMatchObject({ '--scale': '1', '--rotate': '-1.5deg' });
    expect(phoneStyle(poster, SCALE, 1)).toMatchObject({ '--scale': '0.8', '--rotate': '0deg' });
  });

  it('leaves a panel its own size and angle when it names neither', () => {
    expect(phoneStyle({ y: 30 }, SCALE, 0.4)).toMatchObject({ '--scale': '1', '--rotate': '0deg' });
  });
});

describe('parsePhoneMotion', () => {
  it('reads what a panel says, with where its size and angle start', () => {
    expect(
      parsePhoneMotion('{"scale":80,"fromScale":120,"fromRotate":-3,"speed":1,"offset":135}'),
    ).toEqual({
      scale: 80,
      fromScale: 120,
      fromRotate: -3,
      speed: 1,
      offset: 135,
    });
  });

  it('refuses anything that is not motion', () => {
    expect(parsePhoneMotion(undefined)).toBeUndefined();
    expect(parsePhoneMotion('')).toBeUndefined();
    expect(parsePhoneMotion('not json')).toBeUndefined();
    expect(parsePhoneMotion('[1]')).toBeUndefined();
    expect(parsePhoneMotion('{"x":"far"}')).toBeUndefined();
    expect(parsePhoneMotion('{"sideways":3}')).toBeUndefined();
  });
});
