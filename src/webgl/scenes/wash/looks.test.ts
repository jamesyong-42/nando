import { describe, expect, it } from 'vitest';
import {
  carriedSearch,
  DEFAULT_LETTER_LOOK,
  DEFAULT_WASH_LOOK,
  letterLook,
  soaks,
  spreads,
  WASH_LOOKS,
  washLook,
} from './looks';

describe('washLook', () => {
  it('is the default when the address does not say', () => {
    expect(washLook('')).toBe(DEFAULT_WASH_LOOK);
    expect(washLook('?webgl=2')).toBe(DEFAULT_WASH_LOOK);
  });

  it('takes a look by name', () => {
    expect(washLook('?wash=ribbons')).toBe('ribbons');
    expect(washLook('?wash=bloom&webgl=2')).toBe('bloom');
  });

  it('is off for none and for names that are not looks', () => {
    expect(washLook('?wash=none')).toBeUndefined();
    expect(washLook('?wash=splat')).toBeUndefined();
    expect(washLook('?wash=')).toBeUndefined();
  });
});

describe('the kinds of look', () => {
  it('tells ink from flat colour, and a spreading wash from a rising one', () => {
    expect(WASH_LOOKS.filter(soaks)).toEqual(['ink', 'blot']);
    expect(WASH_LOOKS.filter(spreads)).toEqual(['blot', 'bloom']);
  });

  it('defaults to ink', () => {
    expect(soaks(DEFAULT_WASH_LOOK)).toBe(true);
  });
});

describe('letterLook', () => {
  it('takes a look by name, and is the default otherwise', () => {
    expect(letterLook('?letters=stir&wash=tide')).toBe('stir');
    expect(letterLook('?letters=plain')).toBe('plain');
    expect(letterLook('')).toBe(DEFAULT_LETTER_LOOK);
    expect(letterLook('?letters=gravy')).toBe(DEFAULT_LETTER_LOOK);
  });
});

describe('carriedSearch', () => {
  it('keeps the looks and the WebGL switch, and nothing else', () => {
    expect(carriedSearch('?letters=well&text=rise')).toBe('?letters=well');
    expect(carriedSearch('?wash=bloom&text=rise&webgl=2')).toBe('?wash=bloom&webgl=2');
    expect(carriedSearch('?text=rise')).toBe('');
    expect(carriedSearch('')).toBe('');
  });
});
