import { describe, expect, it } from 'vitest';
import { CUE, CUE_ROOM, cueDeclined, cueTurn, roomBelow } from './scroll-cue';

describe('the room below the window', () => {
  it('is what is left of the page', () => {
    expect(roomBelow(0, 900, 4000)).toBe(3100);
    expect(roomBelow(3100, 900, 4000)).toBe(0);
  });

  it('ends where the page does, not where the wash has its runway', () => {
    expect(roomBelow(2000, 900, 4000, 900)).toBe(200);
    expect(roomBelow(2200, 900, 4000, 900)).toBe(0);
    expect(roomBelow(2600, 900, 4000, 900)).toBe(0);
  });

  it('is never less than nothing', () => {
    expect(roomBelow(120, 900, 900)).toBe(0);
    expect(roomBelow(-40, 900, 600)).toBe(0);
  });
});

describe('the scroll cue', () => {
  it('shows while there is somewhere to scroll to', () => {
    expect(cueTurn(3100, false)).toBe('show');
    expect(cueTurn(CUE_ROOM, false)).toBe('show');
  });

  it('rests at the end of a page', () => {
    expect(cueTurn(CUE_ROOM - 1, false)).toBe('rest');
    expect(cueTurn(0, true)).toBe('rest');
  });

  it('looks again while something is in its way', () => {
    expect(cueTurn(3100, true)).toBe('wait');
  });

  it('comes sooner on a page that has just opened than after a scroll', () => {
    expect(CUE.opens).toBeLessThan(CUE.rests);
    expect(CUE.looks).toBeLessThan(CUE.opens);
  });

  it('can be turned off, for the page or for the visit', () => {
    expect(cueDeclined('off', null)).toBe(true);
    expect(cueDeclined(null, 'off')).toBe(true);
    expect(cueDeclined('on', 'off')).toBe(false);
    expect(cueDeclined(null, null)).toBe(false);
  });
});
