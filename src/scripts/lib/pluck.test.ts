import { describe, expect, it } from 'vitest';
import { pluckNote, pluckOf, PLUCK_EVENT, scrollPush } from './pluck';

describe('pluckNote', () => {
  it('gives the top string the highest note and goes down from there', () => {
    const notes = [0, 1, 2, 3, 4].map((string) => pluckNote(string, 5, 11));
    expect(notes).toEqual([10, 8, 6, 4, 2]);
  });

  it('stays within a short scale', () => {
    const notes = [0, 1, 2, 3, 4].map((string) => pluckNote(string, 5, 3));
    expect(notes).toEqual([2, 2, 1, 1, 0]);
    expect(pluckNote(0, 1, 11)).toBe(10);
  });
});

describe('pluckOf', () => {
  it('reads a pluck from its event and nothing from any other', () => {
    const pluck = { string: 1, strings: 5, along: 0.4, strength: 0.7 };
    expect(pluckOf(new CustomEvent(PLUCK_EVENT, { detail: pluck }))).toEqual(pluck);
    expect(pluckOf(new CustomEvent(PLUCK_EVENT, { detail: { string: '1' } }))).toBeUndefined();
    expect(pluckOf(new CustomEvent(PLUCK_EVENT))).toBeUndefined();
    expect(pluckOf(new Event(PLUCK_EVENT))).toBeUndefined();
  });
});

describe('scrollPush', () => {
  it('pushes the strings back as the page starts to move, and on when it stops', () => {
    expect(scrollPush(0, 1000, 0.05, 200)).toBe(50);
    expect(scrollPush(1000, 0, 0.05, 200)).toBe(-50);
    expect(scrollPush(500, 500, 0.05, 200)).toBe(0);
  });

  it('never pushes harder than the limit', () => {
    expect(scrollPush(0, 90_000, 0.05, 200)).toBe(200);
    expect(scrollPush(0, -90_000, 0.05, 200)).toBe(-200);
  });
});
