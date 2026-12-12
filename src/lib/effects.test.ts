import { describe, expect, it } from 'vitest';
import { designed, EFFECT_NAMES, EFFECTS, tuneOf, within } from './effects';
import { effects } from './schema';

describe('the effects’ strengths', () => {
  it('are all 1 as designed, and 1 is within what each allows', () => {
    for (const name of EFFECT_NAMES) {
      expect(designed()[name]).toBe(1);
      expect(EFFECTS[name].min).toBeLessThanOrEqual(1);
      expect(EFFECTS[name].max).toBeGreaterThanOrEqual(1);
    }
  });

  it('are kept inside what each effect allows', () => {
    expect(within('drift', 9)).toBe(EFFECTS.drift.max);
    expect(within('drift', -1)).toBe(0);
    expect(within('marquee', 0)).toBe(EFFECTS.marquee.min);
    expect(within('tilt', Number.NaN)).toBe(1);
  });

  it('are what the data file may hold: nothing said is 1, nothing else is known', () => {
    expect(effects.parse({})).toEqual(designed());
    expect(effects.parse({ tilt: 2 }).tilt).toBe(2);
    expect(effects.safeParse({ tilt: 9 }).success).toBe(false);
    expect(effects.safeParse({ marquee: 0 }).success).toBe(false);
    expect(effects.safeParse({ wobble: 1 }).success).toBe(false);
  });
});

describe('what a page says of them', () => {
  it('is nothing while they are as designed', () => {
    const { attribute, properties } = tuneOf(designed());
    expect(attribute).toBeUndefined();
    expect(Object.values(properties).every((value) => value === undefined)).toBe(true);
  });

  it('is the changed ones, and a property for what CSS makes', () => {
    const { attribute, properties } = tuneOf({ ...designed(), drift: 1.25, marquee: 0.5 });
    expect(JSON.parse(attribute ?? '')).toEqual({ drift: 1.25, marquee: 0.5 });
    expect(properties).toEqual({ '--tune-marquee': '0.5' });
  });
});
