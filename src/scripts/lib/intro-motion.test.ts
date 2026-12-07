import { describe, expect, it } from 'vitest';
import { easeInOut, introMotion, LEAVING, LOGO_GROWTH, phoneIntroMotion } from './intro-motion';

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
    expect(introMotion(0, unit)).toMatchObject({ type: 0, copy: 0, label: 0, logo: 0, worn: 0 });
    expect(introMotion(-40, unit)).toMatchObject({ type: 0, logo: 0 });
  });

  it('follows what the original does in a window 1440 pixels wide', () => {
    // Lettering: 0.84 visible after 20 px, 0.36 after 40, gone by 70.
    expect(1 - introMotion(20, unit).type).toBeCloseTo(0.84, 1);
    expect(1 - introMotion(40, unit).type).toBeCloseTo(0.36, 1);
    expect(introMotion(71, unit).type).toBe(1);
    // The signature: 269 px wide after 20 px (from 127), 2397 after 80, 5080 by 170.
    const width = (scrolled: number) =>
      127 * (1 + (LOGO_GROWTH - 1) * introMotion(scrolled, unit).logo);
    expect(width(20) / 269).toBeCloseTo(1, 1);
    expect(width(80) / 2397).toBeCloseTo(1, 1);
    expect(width(170)).toBeCloseTo(5080, 0);
    // …and as visible as 0.54 after 80 px.
    expect(1 - introMotion(80, unit).logo).toBeCloseTo(0.54, 1);
  });

  it('lets the statement and the label follow the lettering', () => {
    const early = introMotion(30, unit);
    expect(early.type).toBeGreaterThan(0);
    expect(early.copy).toBe(0);
    expect(early.label).toBe(0);
    const later = introMotion(110, unit);
    expect(later.copy).toBe(1);
    expect(later.label).toBeGreaterThan(0);
    expect(later.label).toBeLessThan(1);
    expect(introMotion(220, unit).label).toBe(1);
  });

  it('holds each text until it is gone, and no longer', () => {
    const { holds } = introMotion(0, unit);
    expect(holds.type).toBeCloseTo(LEAVING.type.over * unit);
    expect(introMotion(holds.type, unit).type).toBe(1);
    expect(introMotion(holds.copy, unit).copy).toBe(1);
    expect(introMotion(holds.label, unit).label).toBe(1);
    expect(introMotion(holds.label - 10, unit).label).toBeLessThan(1);
  });

  it('wears the lettering evenly over its stretch', () => {
    expect(introMotion(35, unit).worn).toBeCloseTo(0.5, 1);
    expect(introMotion(500, unit).worn).toBe(1);
  });

  it('does nothing in a window with no width', () => {
    expect(introMotion(100, 0)).toMatchObject({ type: 0, copy: 0, label: 0, logo: 0 });
  });
});

describe('phoneIntroMotion', () => {
  it('leaves over the whole length of the spread', () => {
    expect(phoneIntroMotion(0)).toEqual({ fade: 1, lift: -0, logoScale: 1, logoOpacity: 1 });
    const half = phoneIntroMotion(0.5);
    expect(half.fade).toBe(0.5);
    expect(half.lift).toBe(-2.5);
    expect(half.logoScale).toBeCloseTo(10.75);
    expect(half.logoOpacity).toBeCloseTo(0.15);
    expect(phoneIntroMotion(2)).toMatchObject({ fade: 0, logoScale: LOGO_GROWTH, logoOpacity: 0 });
  });
});
