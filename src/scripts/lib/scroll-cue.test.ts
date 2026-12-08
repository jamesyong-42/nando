import { describe, expect, it } from 'vitest';
import { CUE, CUE_PASS, CUE_ROOM, cueDeclined, cuePass, cueTurn, roomBelow } from './scroll-cue';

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

describe('what passes through the cue', () => {
  const width = 70;
  const size = 14;

  it('goes from one side of the word to the other, and down on the way', () => {
    const start = cuePass(0, width, size);
    const middle = cuePass(CUE_PASS.takes / 2, width, size);
    const end = cuePass(CUE_PASS.takes, width, size);
    expect(start?.x).toBeLessThan(-width / 2);
    expect(middle?.x).toBeCloseTo(0);
    expect(middle?.y).toBeCloseTo(0);
    expect(end?.x).toBeCloseTo(-(start?.x ?? 0));
    expect(end?.y).toBeGreaterThan(start?.y ?? 0);
  });

  it('is over after its time, and comes again later', () => {
    expect(cuePass(CUE_PASS.takes + 0.01, width, size)).toBeUndefined();
    expect(cuePass(-0.01, width, size)).toBeUndefined();
    expect(CUE_PASS.every).toBeGreaterThan(CUE_PASS.takes * 1000);
  });
});
