import { describe, expect, it } from 'vitest';
import { CALM, Picks, stirred, TURN, turned, WAVE, waveDelay } from './picks';

describe('turned', () => {
  it('goes from one state to the other in the time a turn takes', () => {
    expect(turned(0, 1, 10, 9)).toBe(0);
    expect(turned(0, 1, 10, 10)).toBe(0);
    // It sets off at once and eases into place: most of the way by half-time.
    expect(turned(0, 1, 10, 10 + TURN / 2)).toBeCloseTo(0.875);
    expect(turned(0, 1, 10, 10 + TURN)).toBe(1);
    expect(turned(1, 0, 10, 10 + TURN * 3)).toBe(0);
  });
});

describe('waveDelay', () => {
  it('grows with the distance in ems, up to a limit', () => {
    expect(waveDelay(0, 40)).toBe(0);
    expect(waveDelay(80, 40)).toBeCloseTo(2 * WAVE.perEm);
    expect(waveDelay(1e6, 40)).toBe(WAVE.most);
    expect(waveDelay(100, 0)).toBe(0);
  });
});

describe('stirred', () => {
  it('comes to rest', () => {
    expect(stirred(0)).toBe(1);
    expect(stirred(CALM / 2)).toBeCloseTo(0.5);
    expect(stirred(CALM)).toBe(0);
    expect(stirred(CALM * 2)).toBe(0);
  });
});

describe('Picks', () => {
  const corners = (picks: Picks, letter: number) =>
    [0, 1, 2, 3].map((corner) => [...picks.values.slice(letter * 12 + corner * 3).slice(0, 3)]);

  it('starts with every letter sharp and nothing to do', () => {
    const picks = new Picks(3);
    expect(picks.some(0)).toBe(false);
    expect(picks.turning(0)).toBe(false);
    expect(corners(picks, 2)[3]?.slice(0, 2)).toEqual([0, 0]);
  });

  it('turns the letters that changed, each after its own delay, on all four corners', () => {
    const picks = new Picks(3);
    expect(picks.aim([0, 1, 1], 5, (letter) => letter * 0.1)).toBe(true);
    expect(corners(picks, 0)[0]?.slice(0, 2)).toEqual([0, 0]);
    for (const corner of corners(picks, 2)) {
      expect(corner[0]).toBe(0);
      expect(corner[1]).toBe(1);
      expect(corner[2]).toBeCloseTo(5.2);
    }
    expect(picks.some(5)).toBe(true);
    expect(picks.turning(5.2 + TURN - 0.01)).toBe(true);
    expect(picks.turning(5.2 + TURN + 0.01)).toBe(false);
    // Out of focus, they still count once the turn is over.
    expect(picks.some(100)).toBe(true);
  });

  it('says so when nothing changed', () => {
    const picks = new Picks(2);
    picks.aim([1, 0], 1, () => 0);
    expect(picks.aim([1, 0], 2, () => 0)).toBe(false);
  });

  it('turns a letter back from where it had got to', () => {
    const picks = new Picks(1);
    picks.aim([1], 0, () => 0);
    picks.aim([0], TURN / 2, () => 0);
    const [from, to, since] = corners(picks, 0)[0] ?? [];
    expect(from).toBeCloseTo(0.875);
    expect(to).toBe(0);
    expect(since).toBeCloseTo(TURN / 2);
    expect(picks.some(TURN / 2 + TURN + 0.01)).toBe(false);
  });

  it('sets letters at once when no delay is given', () => {
    const picks = new Picks(2);
    picks.aim([1, 1], 3);
    expect(corners(picks, 1)[0]?.slice(0, 2)).toEqual([1, 1]);
    expect(picks.turning(3)).toBe(false);
    expect(picks.some(3)).toBe(true);
    picks.aim([0, 0], 4);
    expect(picks.some(4)).toBe(false);
  });
});
