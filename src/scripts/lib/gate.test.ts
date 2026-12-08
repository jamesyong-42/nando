import { describe, expect, it } from 'vitest';
import { advance, GATE, gateHolds } from './gate';

/** The bar after `seconds`, in 60 steps a second. */
function after(seconds: number, arrived: number, from = 0): number {
  let shown = from;
  for (let i = 0; i < Math.round(seconds * 60); i++) shown = advance(shown, arrived, 1 / 60);
  return shown;
}

describe('advance', () => {
  it('crosses the window at an even pace, however fast everything arrived', () => {
    expect(after(GATE.fills / 2, 1)).toBeCloseTo(0.5, 1);
    expect(after(GATE.fills - 0.05, 1)).toBeLessThan(1);
    expect(after(GATE.fills + 0.05, 1)).toBe(1);
  });

  it('is full only once everything is there', () => {
    expect(after(60, 0.99)).toBeLessThan(1);
    expect(after(60, 0)).toBeLessThan(GATE.ahead + 0.001);
  });

  it('creeps on while it waits, and never goes back', () => {
    const waited = after(1, 0.4, 0.4);
    expect(waited).toBeGreaterThan(0.4);
    expect(after(1, 0.4, waited)).toBeGreaterThan(waited);
    expect(advance(0.7, 0.2, 1 / 60)).toBeGreaterThanOrEqual(0.7);
  });

  it('stops at what has arrived on the way up', () => {
    expect(advance(0.29, 0.3, 1)).toBe(0.3);
  });
});

describe('gateHolds', () => {
  it('holds until the gate opens', () => {
    expect(gateHolds('loading')).toBe(true);
    expect(gateHolds('falling')).toBe(true);
    expect(gateHolds('open')).toBe(false);
    expect(gateHolds(undefined)).toBe(false);
  });
});
