import { describe, expect, it } from 'vitest';
import {
  GENTLE_REACH,
  gentleShift,
  parsePhoneMotion,
  phoneProgress,
  phoneStyle,
} from './phone-motion';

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

describe('phoneProgress, against the original on the desktop', () => {
  /** The window it was measured in there: 1440 px wide (1034 units), 900 px high. */
  const UNIT = 1440 / 1034;
  /** A panel far down the page, `since` canvas units of scrolling after its top met the window's bottom. */
  const after = (since: number) => ({
    elementTop: 5000 * UNIT,
    scrollY: 5000 * UNIT - 900 + since * UNIT,
    viewportHeight: 900,
    scale: UNIT,
  });

  it('eases by squares: a picture that only shrinks, a fifth smaller at speed 0.8', () => {
    // Measured: 0.971 of its size at 100 units, 0.887 at 200, 0.816 at 300, 0.8 from 380.
    const hero = { scale: 80, speed: 0.8 };
    const size = (since: number) => 1 - 0.2 * phoneProgress(hero, after(since));
    expect(size(100)).toBeCloseTo(0.971, 2);
    expect(size(200)).toBeCloseTo(0.887, 2);
    expect(size(300)).toBeCloseTo(0.816, 2);
    expect(size(380)).toBe(0.8);
  });

  it('is under way for the length of a move that goes two ways at once', () => {
    // Measured: 335 units sideways and 210 down at speed 1, 118 sideways after 166 units
    // of scrolling, 212 after 226, 314 after 326: 395 units in all, not 335.
    const poster = { x: -335, y: 210, speed: 1 };
    expect(phoneProgress(poster, after(166)) * 335).toBeCloseTo(118, 0);
    expect(phoneProgress(poster, after(226)) * 335).toBeCloseTo(212, 0);
    expect(phoneProgress(poster, after(326)) * 335).toBeCloseTo(314, 0);
    expect(phoneProgress(poster, after(396))).toBe(1);
  });

  it('starts fast and slows down where the original eases "out"', () => {
    // Measured: a row of pictures 815 units sideways at speed 0.3, starting 110 units
    // early: 38 units after 63 of scrolling, 371 after 710, 611 after 1356, 733 after 1854.
    const row = { x: -815, speed: 0.3, offset: -110, ease: 'out' as const };
    const moved = (since: number) => phoneProgress(row, after(since - 110)) * 815;
    expect(Math.abs(moved(63) - 38)).toBeLessThan(1);
    expect(Math.abs(moved(710) - 371)).toBeLessThan(1);
    expect(Math.abs(moved(1356) - 611)).toBeLessThan(1);
    expect(Math.abs(moved(1854) - 733)).toBeLessThan(1);
  });

  it('starts as the panel reaches the middle of the window, or its top, where it says so', () => {
    // Measured: copy that rises 45 units at speed 0.3 from the middle: 150 units of travel
    // that begin 323 units of scrolling after its top met the window's bottom.
    const copy = { y: -45, speed: 0.3, at: 'center' as const };
    expect(phoneProgress(copy, after(320))).toBe(0);
    expect(phoneProgress(copy, after(323 + 75))).toBeCloseTo(0.5, 1);
    expect(phoneProgress(copy, after(324 + 150))).toBe(1);
    // Measured: a picture that shrinks from the top of the window: untouched 640 units in.
    const late = { y: -20, scale: 55, fromScale: 110, speed: 0.2, at: 'top' as const };
    expect(phoneProgress(late, after(640))).toBe(0);
    expect(phoneProgress(late, after(647 + 100))).toBe(1);
  });

  it('lets panels that share one animation travel together, by a negative offset', () => {
    // Measured: three pictures one under another, 337 units apart, 673 units down at
    // speed 0.2: the second has moved 49.3 units when the first has, 646 units after
    // the first one's top met the window's bottom.
    const first = { y: 673, speed: 0.2 };
    const second = { y: 673, speed: 0.2, offset: -337 };
    expect(phoneProgress(first, after(646)) * 673).toBeCloseTo(49.6, 0);
    expect(phoneProgress(second, after(646 - 337)) * 673).toBeCloseTo(49.6, 0);
  });
});

describe('phoneStyle', () => {
  it('says how far a panel that fades in has come, and nothing for one that does not', () => {
    expect(phoneStyle({ y: -30, fade: true }, SCALE, 0.25)['--fade']).toBe('0.25');
    expect(phoneStyle({ y: -30, fade: true }, SCALE, 1)['--fade']).toBe('1');
    expect('--fade' in phoneStyle({ y: -30 }, SCALE, 0.25)).toBe(false);
  });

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

  it('reads where a travel starts, how it is eased and whether the panel fades in', () => {
    expect(parsePhoneMotion('{"y":-30,"speed":0.2,"at":"center","fade":true}')).toEqual({
      y: -30,
      speed: 0.2,
      at: 'center',
      fade: true,
    });
    expect(parsePhoneMotion('{"x":-815,"ease":"out"}')).toEqual({ x: -815, ease: 'out' });
    expect(parsePhoneMotion('{"x":-815,"ease":"bounce"}')).toBeUndefined();
    expect(parsePhoneMotion('{"at":"bottom"}')).toBeUndefined();
    expect(parsePhoneMotion('{"fade":1}')).toBeUndefined();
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

describe('gentleShift', () => {
  // A window 1728 × 878, as the owner's: its height is 525 units.
  const scale = 1711 / 1024;
  const at = (units: number, reach = GENTLE_REACH.desktop) =>
    gentleShift(878 / 2 + units * scale, 878, reach, scale, 2) / scale;

  it('is at its set place in the middle of the window', () => {
    expect(at(0)).toBe(0);
    expect(Math.abs(at(50))).toBeLessThan(0.5);
  });

  it('comes in below its place and leaves above it, by no more than its reach', () => {
    expect(at(300)).toBeGreaterThan(5);
    expect(at(-300)).toBeCloseTo(-at(300), 5);
    expect(at(5000)).toBeCloseTo(GENTLE_REACH.desktop, 0);
    expect(at(-5000)).toBeCloseTo(-GENTLE_REACH.desktop, 0);
  });

  it('never brings two together, and keeps a grid a grid', () => {
    // Tiles 316 units high, 20 apart, at every place the window can have them.
    for (let middle = -900; middle < 900; middle += 7) {
      const gap = 20 + at(middle + 336) - at(middle);
      expect(gap).toBeGreaterThanOrEqual(19.4);
      expect(gap).toBeLessThan(33);
      // Against something that stands still, on either side.
      expect(20 - Math.abs(at(middle))).toBeGreaterThan(7);
    }
    // With a gap in the middle of the window, it is the one that was set, nearly.
    expect(20 + at(168) - at(-168)).toBeLessThan(25);
  });

  it('is made in whole device pixels', () => {
    for (let middle = 0; middle < 900; middle += 13) {
      expect((gentleShift(middle, 878, 12, scale, 2) * 2) % 1).toBeCloseTo(0, 9);
    }
  });
});
