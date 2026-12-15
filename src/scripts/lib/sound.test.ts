import { describe, expect, it } from 'vitest';
import {
  arpeggioNote,
  cutoffAt,
  distortionCurve,
  noteAt,
  panAt,
  SCALE,
  SOUND,
  wobbleAt,
} from './sound';

describe('the note under the pointer', () => {
  it('runs up the scale from left to right', () => {
    expect(noteAt(0)).toBe(130.81);
    expect(noteAt(0.5)).toBe(SCALE[5]);
    expect(noteAt(0.999)).toBe(523.25);
    expect(noteAt(1)).toBe(523.25);
    expect(noteAt(-2)).toBe(130.81);
    expect(noteAt(3)).toBe(523.25);
  });

  it('is an arpeggio’s root, third, fifth and octave in turn when the pointer is fast', () => {
    // At the left: the scale's first, third, fifth and eighth notes.
    expect([0, 1, 2, 3, 4].map((step) => arpeggioNote(0, step))).toEqual([
      SCALE[0],
      SCALE[2],
      SCALE[4],
      SCALE[7],
      SCALE[0],
    ]);
    // At the right the root is the scale's eighth note, and the rest stop at its top.
    expect(arpeggioNote(1, 0)).toBe(SCALE[7]);
    expect(arpeggioNote(1, 1)).toBe(SCALE[9]);
    expect(arpeggioNote(1, 3)).toBe(SCALE[10]);
  });
});

describe('where the pointer is', () => {
  it('places the sound between the ears, not all the way', () => {
    expect(panAt(0)).toBeCloseTo(-0.8);
    expect(panAt(0.5)).toBeCloseTo(0);
    expect(panAt(1)).toBeCloseTo(0.8);
  });

  it('opens the filter towards the top of the window, and sweeps it faster there', () => {
    expect(cutoffAt(1)).toBe(150);
    expect(cutoffAt(0.5)).toBeCloseTo(150 + 0.25 * 2250);
    expect(cutoffAt(0)).toBe(2400);
    expect(wobbleAt(1)).toBe(0.5);
    expect(wobbleAt(0)).toBe(6.5);
  });
});

describe('the curve that drives the sound in chaos', () => {
  const curve = distortionCurve(SOUND.drive, 1000);

  it('is the original’s, sample for sample', () => {
    const at = (i: number) => {
      const x = (i * 2) / 1000 - 1;
      return ((3 + 350) * x * 20 * (Math.PI / 180)) / (Math.PI + 350 * Math.abs(x));
    };
    for (const i of [0, 1, 250, 499, 500, 501, 999]) expect(curve[i]).toBeCloseTo(at(i), 6);
  });

  it('passes silence as silence, and is as loud one way as the other', () => {
    expect(curve[500]).toBe(0);
    expect(curve[400]).toBeCloseTo(-(curve[600] ?? 0), 6);
    // It lifts quiet sound steeply and flattens loud sound: that is what distorts.
    expect(curve[510] ?? 0).toBeGreaterThan(0.2);
    expect(curve[999] ?? 0).toBeLessThan(0.4);
  });
});
