import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXT_EFFECTS, textEffects } from './effects';

describe('textEffects', () => {
  it('uses the defaults when the address does not choose', () => {
    const effects = textEffects('');
    expect(effects.arrival).toBe('focus');
    expect([...effects.touches].sort()).toEqual(['bold', 'loupe']);
    expect(DEFAULT_TEXT_EFFECTS).toContain(effects.arrival);
  });

  it('reads a list from ?text=, whatever its case and spacing', () => {
    const effects = textEffects('?text=Rise,%20tint');
    expect(effects.arrival).toBe('rise');
    expect([...effects.touches]).toEqual(['tint']);
  });

  it('takes the first arrival named', () => {
    expect(textEffects('?text=swell,focus').arrival).toBe('swell');
  });

  it('can leave out the arrival or the pointer', () => {
    expect(textEffects('?text=bold').arrival).toBeUndefined();
    expect(textEffects('?text=rise').touches.size).toBe(0);
  });

  it('leaves the text as HTML sets it for ?text=none and for unknown names', () => {
    for (const search of ['?text=none', '?text=sparkle', '?text=']) {
      const effects = textEffects(search);
      expect(effects.arrival).toBeUndefined();
      expect(effects.touches.size).toBe(0);
    }
  });
});
