import { describe, expect, it } from 'vitest';
import { DEFAULT_TITLE_EFFECTS, titleEffects } from './effects';

describe('titleEffects', () => {
  it('uses the default effects when the address does not choose', () => {
    expect([...titleEffects('')]).toEqual(DEFAULT_TITLE_EFFECTS);
    expect([...titleEffects('?webgl=on')]).toEqual(DEFAULT_TITLE_EFFECTS);
  });

  it('takes a list of names, in any case and with spaces', () => {
    expect([...titleEffects('?title=flood,thin')]).toEqual(['flood', 'thin']);
    expect([...titleEffects('?title=Drag,%20SWELL')]).toEqual(['swell', 'drag']);
  });

  it('ignores names it does not know, so `none` turns every effect off', () => {
    expect([...titleEffects('?title=none')]).toEqual([]);
    expect([...titleEffects('?title=sparkle,hollow')]).toEqual(['hollow']);
    expect([...titleEffects('?title=')]).toEqual([]);
  });
});
