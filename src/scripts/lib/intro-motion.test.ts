import { describe, expect, it } from 'vitest';
import { easeInOut, introMotion, LEAVING, MENU, menuShown, phoneIntroMotion } from './intro-motion';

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
  // A window 1440 pixels wide on the original: 1440 / 1024 pixels to the unit.
  const unit = 1440 / 1024;

  it('leaves everything as it is at the top of the page', () => {
    expect(introMotion(0, unit)).toMatchObject({ type: 0, copy: 0, worn: 0 });
    expect(introMotion(-40, unit)).toMatchObject({ type: 0, copy: 0 });
  });

  it('follows what the original does in a window 1440 pixels wide', () => {
    // Lettering: 0.84 visible after 20 px, 0.36 after 40, gone by 70.
    expect(1 - introMotion(20, unit).type).toBeCloseTo(0.84, 1);
    expect(1 - introMotion(40, unit).type).toBeCloseTo(0.36, 1);
    expect(introMotion(71, unit).type).toBe(1);
  });

  it('lets the statement follow the lettering', () => {
    const early = introMotion(30, unit);
    expect(early.type).toBeGreaterThan(0);
    expect(early.copy).toBe(0);
    const later = introMotion(70, unit);
    expect(later.copy).toBeGreaterThan(0);
    expect(later.copy).toBeLessThan(1);
    expect(introMotion(110, unit).copy).toBe(1);
  });

  it('holds each text until it is gone, and no longer', () => {
    const { holds } = introMotion(0, unit);
    expect(holds.type).toBeCloseTo(LEAVING.type.over * unit);
    expect(introMotion(holds.type, unit).type).toBe(1);
    expect(introMotion(holds.copy, unit).copy).toBe(1);
    expect(introMotion(holds.copy - 10, unit).copy).toBeLessThan(1);
  });

  it('wears the lettering evenly over its stretch', () => {
    expect(introMotion(35, unit).worn).toBeCloseTo(0.5, 1);
    expect(introMotion(500, unit).worn).toBe(1);
  });

  it('does nothing in a window with no width', () => {
    expect(introMotion(100, 0)).toMatchObject({ type: 0, copy: 0, worn: 0 });
  });
});

describe('menuShown', () => {
  const unit = 1440 / 1024;

  it('brings the menu in as the last of the words leaves', () => {
    expect(menuShown(0, unit, 'held')).toBe(0);
    // It starts once the lettering, which lies where the menu stands, has gone…
    const start = MENU.held.from * unit;
    expect(introMotion(start, unit).type).toBe(1);
    expect(menuShown(start, unit, 'held')).toBe(0);
    // …while the statement is still going, and is there soon after that has gone.
    const later = introMotion(start + 20, unit).copy;
    expect(later).toBeGreaterThan(0.5);
    expect(later).toBeLessThan(1);
    expect(menuShown(start + 20, unit, 'held')).toBeGreaterThan(0);
    expect(menuShown(101 * unit, unit, 'held')).toBe(1);
  });

  it('waits for words that are not held to have gone past it', () => {
    expect(menuShown(400 * unit, unit, 'loose')).toBe(0);
    expect(menuShown(484 * unit, unit, 'loose')).toBe(1);
    expect(menuShown(840, 1, 'phone')).toBe(0);
    expect(menuShown(901, 1, 'phone')).toBe(1);
  });

  it('is not there in a window with no width, or above the top of the page', () => {
    expect(menuShown(100, 0, 'held')).toBe(0);
    expect(menuShown(-40, unit, 'held')).toBe(0);
  });
});

describe('phoneIntroMotion', () => {
  it('leaves over the whole length of the spread', () => {
    expect(phoneIntroMotion(0)).toEqual({ fade: 1, lift: -0 });
    expect(phoneIntroMotion(0.5)).toEqual({ fade: 0.5, lift: -2.5 });
    expect(phoneIntroMotion(2)).toEqual({ fade: 0, lift: -5 });
  });
});
