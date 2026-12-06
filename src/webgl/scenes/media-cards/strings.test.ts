import { describe, expect, it } from 'vitest';
import { stringCount, Strings } from './strings';

const FRAME = 1 / 60;

function run(strings: Strings, seconds: number) {
  let furthest = 0;
  for (let time = 0; time < seconds - 1e-9; time += FRAME) {
    strings.step(FRAME);
    for (const position of strings.position) furthest = Math.max(furthest, Math.abs(position));
  }
  return furthest;
}

describe('stringCount', () => {
  it('cuts a picture into strings about 7 px wide, within limits', () => {
    expect(stringCount(420)).toBe(60);
    expect(stringCount(20)).toBe(16);
    expect(stringCount(5000)).toBe(200);
  });
});

describe('Strings', () => {
  it('starts at rest', () => {
    const strings = new Strings(40);
    expect(strings.resting).toBe(true);
    strings.step(FRAME);
    expect([...strings.position].every((position) => position === 0)).toBe(true);
  });

  it('plucks the strings the pointer comes onto, not the one it started on', () => {
    const strings = new Strings(40);
    strings.pluck(10.5 / 40, 13.5 / 40, 1400);
    strings.step(1 / 240);
    const moved = [...strings.position].flatMap((position, index) => (position > 0 ? [index] : []));
    expect(moved).toEqual([11, 12, 13]);
    expect(strings.resting).toBe(false);
  });

  it('plucks the other way when the pointer moves left', () => {
    const strings = new Strings(40);
    strings.pluck(13.5 / 40, 10.5 / 40, -1400);
    strings.step(1 / 240);
    const moved = [...strings.position].flatMap((position, index) => (position < 0 ? [index] : []));
    expect(moved).toEqual([10, 11, 12]);
  });

  it('does nothing while the pointer stays on one string', () => {
    const strings = new Strings(40);
    strings.pluck(10.2 / 40, 10.8 / 40, 1400);
    expect(strings.resting).toBe(true);
  });

  it('ignores movement that starts or ends off the picture', () => {
    const strings = new Strings(40);
    strings.pluck(-0.3, 1.4, 1400);
    expect(strings.resting).toBe(false);
    expect(run(strings, 0.2)).toBeLessThanOrEqual(1);
  });

  it('carries a pluck sideways to strings that were not touched', () => {
    const strings = new Strings(40);
    strings.pluck(19.5 / 40, 20.5 / 40, 1400);
    expect(strings.position[23]).toBe(0);
    let reached = 0;
    for (let time = 0; time < 0.4; time += FRAME) {
      strings.step(FRAME);
      reached = Math.max(reached, Math.abs(strings.position[23] ?? 0));
    }
    expect(reached).toBeGreaterThan(0.01);
  });

  it('stays within its travel however hard it is plucked', () => {
    const strings = new Strings(40);
    for (let time = 0; time < 1; time += FRAME) {
      strings.pluck(0, 1, 9000);
      strings.pluck(1, 0, 9000);
      strings.step(FRAME);
    }
    expect(run(strings, 1)).toBeLessThanOrEqual(1);
  });

  it('swings well into its travel when plucked at full speed', () => {
    const strings = new Strings(40);
    strings.pluck(0.2, 0.6, 1000);
    const furthest = run(strings, 0.3);
    expect(furthest).toBeGreaterThan(0.5);
    expect(furthest).toBeLessThan(1);
  });

  it('dies down and rests exactly', () => {
    const strings = new Strings(40);
    strings.pluck(0.2, 0.6, 1400);
    expect(run(strings, 0.3)).toBeGreaterThan(0.3);
    run(strings, 6);
    expect(strings.resting).toBe(true);
    expect([...strings.position].every((position) => position === 0)).toBe(true);
  });

  it('writes positions as bytes around 128', () => {
    const strings = new Strings(16);
    const bytes = new Uint8Array(16);
    strings.write(bytes);
    expect([...bytes].every((byte) => byte === 128)).toBe(true);
    strings.pluck(0.4, 0.6, 1400);
    run(strings, 0.05);
    strings.write(bytes);
    expect(Math.max(...bytes)).toBeGreaterThan(140);
    expect(Math.max(...bytes)).toBeLessThanOrEqual(255);
  });
});
