import { describe, expect, it } from 'vitest';
import { carriedSearch, DEFAULT_WASH_LOOK, washLook } from './looks';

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

describe('carriedSearch', () => {
  it('keeps the look and the WebGL switch, and nothing else', () => {
    expect(carriedSearch('?wash=bloom&text=rise&webgl=2')).toBe('?wash=bloom&webgl=2');
    expect(carriedSearch('?text=rise')).toBe('');
    expect(carriedSearch('')).toBe('');
  });
});
