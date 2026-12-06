import { describe, expect, it } from 'vitest';
import { cardEffects, DEFAULT_CARD_EFFECTS } from './card-effects';

describe('cardEffects', () => {
  it('uses the default without a choice', () => {
    expect([...cardEffects('')]).toEqual(DEFAULT_CARD_EFFECTS);
    expect([...cardEffects('?webgl=off')]).toEqual(DEFAULT_CARD_EFFECTS);
  });

  it('takes one or several names', () => {
    expect([...cardEffects('?hover=ripple')]).toEqual(['ripple']);
    expect([...cardEffects('?hover=strum,tilt')]).toEqual(['tilt', 'strum']);
    expect([...cardEffects('?webgl=2&hover=Drag,%20ripple')]).toEqual(['drag', 'ripple']);
  });

  it('turns everything off with none, an empty value or unknown names', () => {
    expect(cardEffects('?hover=none').size).toBe(0);
    expect(cardEffects('?hover=').size).toBe(0);
    expect(cardEffects('?hover=sparkle').size).toBe(0);
  });
});
