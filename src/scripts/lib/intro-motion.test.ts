import { describe, expect, it } from 'vitest';
import { easeInOut, introMotion, leaving, MENU, menuShown, phoneIntroMotion } from './intro-motion';

describe('easeInOut', () => {
  it('starts and ends slowly and stays within 0…1', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.25)).toBeCloseTo(0.125);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(0.75)).toBeCloseTo(0.875);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(-3)).toBe(0);
    expect(easeInOut(3)).toBe(1);
  });
});

describe('introMotion', () => {
  const unit = 1440 / 1024;
  const height = 900;
  const at = (units: number) => introMotion(units * unit, unit, height);
  const { type, copy } = leaving(height / unit);

  it('leaves everything as it is at the top of the page', () => {
    for (const units of [0, -40]) {
      expect(at(units)).toMatchObject({ type: 0, copy: 0, worn: { type: 0, copy: 0 } });
    }
  });

  it('takes the statement away first, from the first of the scroll', () => {
    expect(copy.from).toBe(0);
    expect(at(5).copy).toBeGreaterThan(0);
    expect(at(copy.over)).toMatchObject({ copy: 1, type: 0 });
  });

  it('has the statement gone before the first card reaches it, in any window', () => {
    // The statement's foot, and where intro.css lets the first card start (canvas units).
    const foot = 436.4;
    for (const window of [300, 440, 481, 525, 576, 640, 1024, 2000]) {
      const card = Math.max(window, 481);
      const gone = leaving(window).copy.over;
      // The card's own travel takes it up a little faster than the page: 2 units at most.
      expect(card - gone - 2).toBeGreaterThan(foot);
    }
  });

  it('lets the lettering go only once the first card is over it', () => {
    for (const window of [440, 525, 576, 640, 1024, 2000]) {
      const card = Math.max(window, 481);
      const going = leaving(window);
      const letteringFoot = 445;
      expect(card - going.type.from).toBeLessThan(letteringFoot);
      expect(going.type.from).toBeGreaterThan(copy.over);
      // It is still there half-way, and gone as the card comes to the top of the window.
      expect(card - going.type.from - going.type.over).toBeGreaterThan(0);
      expect(card - going.type.from - going.type.over).toBeLessThan(150);
    }
    expect(at(type.from + type.over / 2).type).toBeCloseTo(0.5);
  });

  it('holds each text until it is gone, and no longer', () => {
    const { holds } = at(0);
    for (const text of ['type', 'copy'] as const) {
      expect(introMotion(holds[text], unit, height)[text]).toBeCloseTo(1);
      expect(introMotion(holds[text] - 10, unit, height)[text]).toBeLessThan(1);
    }
  });

  it('wears each text evenly over its stretch', () => {
    expect(at(copy.over / 4).worn.copy).toBeCloseTo(0.25);
    expect(at(type.from + type.over / 4).worn.type).toBeCloseTo(0.25);
    expect(at(2000).worn).toEqual({ type: 1, copy: 1 });
  });

  it('does nothing in a window with no width', () => {
    expect(introMotion(100, 0, height)).toMatchObject({ type: 0, copy: 0 });
  });
});

describe('menuShown', () => {
  const unit = 1440 / 1024;

  it('brings the menu in as the last of the words leaves', () => {
    // Counted from the end of the lettering's stretch, which lies where the menu stands.
    const { type } = leaving(640);
    const lettering = (past: number) =>
      introMotion((type.from + type.over + past) * unit, unit, 900).type;
    expect(menuShown(MENU.held.from * unit, unit, 'held')).toBe(0);
    expect(lettering(MENU.held.from)).toBeGreaterThan(0.9);
    expect(menuShown(-25 * unit, unit, 'held')).toBeCloseTo(0.5);
    expect(menuShown(0, unit, 'held')).toBe(1);
    expect(lettering(0)).toBeCloseTo(1);
  });

  it('waits for words that are not held to have gone past it', () => {
    expect(menuShown(400 * unit, unit, 'loose')).toBe(0);
    expect(menuShown(484 * unit, unit, 'loose')).toBe(1);
    expect(menuShown(840, 1, 'phone')).toBe(0);
    expect(menuShown(901, 1, 'phone')).toBe(1);
  });

  it('is not there in a window with no width, or above the top of the page', () => {
    expect(menuShown(100, 0, 'held')).toBe(0);
    expect(menuShown(-400, unit, 'held')).toBe(0);
    expect(menuShown(-40, unit, 'loose')).toBe(0);
  });
});

describe('phoneIntroMotion', () => {
  it('leaves over the whole length of the spread', () => {
    expect(phoneIntroMotion(0)).toEqual({ fade: 1, lift: -0 });
    expect(phoneIntroMotion(0.5)).toEqual({ fade: 0.5, lift: -2.5 });
    expect(phoneIntroMotion(2)).toEqual({ fade: 0, lift: -5 });
  });
});
