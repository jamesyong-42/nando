import { describe, expect, it } from 'vitest';
import { StringField } from './simulation';

const POINTS = 161;

function run(field: StringField, seconds: number, frame = 1 / 60) {
  for (let t = 0; t < seconds; t += frame) field.step(frame);
}

function largestOffset(field: StringField, string = 0) {
  let largest = 0;
  for (let i = 0; i < field.points; i++)
    largest = Math.max(largest, Math.abs(field.offset(string, i)));
  return largest;
}

describe('StringField', () => {
  it('starts at rest', () => {
    const field = new StringField(5, POINTS);
    expect(field.settled).toBe(true);
    expect(largestOffset(field)).toBe(0);
  });

  it('moves when plucked and comes back exactly to rest', () => {
    const field = new StringField(5, POINTS);
    field.pluck(2, 0.5, 400);
    run(field, 0.1);
    expect(field.settled).toBe(false);
    expect(largestOffset(field, 2)).toBeGreaterThan(5);
    run(field, 8);
    expect(field.settled).toBe(true);
    expect(largestOffset(field, 2)).toBe(0);
  });

  it('keeps the ends fixed', () => {
    const field = new StringField(1, POINTS);
    field.pluck(0, 0.02, 600);
    for (let frame = 0; frame < 120; frame++) {
      field.step(1 / 60);
      expect(field.offset(0, 0)).toBe(0);
      expect(field.offset(0, POINTS - 1)).toBe(0);
    }
  });

  it('never gains energy, even with long frames', () => {
    const field = new StringField(1, POINTS);
    field.pluck(0, 0.5, 600);
    let initialPeak = 0;
    for (let frame = 0; frame < 12; frame++) {
      field.step(1 / 60);
      initialPeak = Math.max(initialPeak, largestOffset(field));
    }
    let laterPeak = 0;
    for (let frame = 0; frame < 300; frame++) {
      field.step(1 / 15);
      laterPeak = Math.max(laterPeak, largestOffset(field));
    }
    expect(laterPeak).toBeLessThanOrEqual(initialPeak);
  });

  it('sends waves outwards from the pluck', () => {
    const field = new StringField(1, POINTS);
    field.pluck(0, 0.5, 400);
    run(field, 0.3);
    // c = 0.55 lengths/s, so after 0.3 s each wave front is ~0.165 from the centre.
    const front = field.offset(0, Math.round(0.665 * (POINTS - 1)));
    const far = field.offset(0, Math.round(0.95 * (POINTS - 1)));
    expect(Math.abs(front)).toBeGreaterThan(Math.abs(far) * 10);
  });

  it('keeps strings independent', () => {
    const field = new StringField(3, POINTS);
    field.pluck(0, 0.5, 400);
    run(field, 0.5);
    expect(largestOffset(field, 1)).toBe(0);
    expect(largestOffset(field, 2)).toBe(0);
  });

  it('rejects unstable settings', () => {
    expect(() => new StringField(1, 2000, { speed: 0.55, damping: 1 })).toThrow(RangeError);
  });
});

describe('StringField timing', () => {
  it('settles within four seconds of the strongest pluck', () => {
    const field = new StringField(1, POINTS);
    field.pluck(0, 0.5, 600);
    let seconds = 0;
    while (!field.settled && seconds < 10) {
      field.step(1 / 60);
      seconds += 1 / 60;
    }
    expect(seconds).toBeLessThan(4);
  });
});
