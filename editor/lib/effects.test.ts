import { describe, expect, it } from 'vitest';
import { designed, EFFECT_NAMES, EFFECTS } from '../../src/lib/effects.ts';
import { effects as shape } from '../../src/lib/schema.ts';
import { asDesigned, effectsFrom, fromPercent, percent, range, STEP } from './effects.ts';

describe('the strengths the sliders hold', () => {
  it('are as designed for a file that says nothing, or nothing of use', () => {
    expect(effectsFrom({})).toEqual(designed());
    expect(effectsFrom(null)).toEqual(designed());
    expect(effectsFrom({ tilt: 'far', wobble: 3 })).toEqual(designed());
    expect(asDesigned(effectsFrom({}))).toBe(true);
  });

  it('are what the file says, inside what each effect allows', () => {
    const held = effectsFrom({ tilt: 2, drift: 9 });
    expect(held.tilt).toBe(2);
    expect(held.drift).toBe(EFFECTS.drift.max);
    expect(asDesigned(held)).toBe(false);
  });

  it('are always something the site accepts', () => {
    for (const name of EFFECT_NAMES) {
      const { min, max } = range(name);
      for (let value = min; value <= max; value += STEP) {
        const doc = { ...designed(), [name]: fromPercent(name, value) };
        expect(shape.safeParse(doc).success).toBe(true);
      }
      expect(fromPercent(name, max + 500)).toBe(EFFECTS[name].max);
      expect(fromPercent(name, -500)).toBe(EFFECTS[name].min);
    }
  });

  it('go to the slider and back unchanged', () => {
    expect(percent(1)).toBe(100);
    expect(fromPercent('tilt', percent(1.35))).toBe(1.35);
    // Every slider can stand at 100, as designed.
    for (const name of EFFECT_NAMES) {
      const { min, max } = range(name);
      expect((100 - min) % STEP).toBe(0);
      expect(max).toBeGreaterThanOrEqual(100);
    }
  });
});
