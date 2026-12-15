/**
 * The generative sound, as numbers. They are the original site's: read from its own
 * code (the custom code on its opening page), number for number, and kept that way.
 * Change one only to follow a change there.
 */

/** A major pentatonic scale from C3 to C5, in Hz. */
export const SCALE = [
  130.81, 146.83, 164.81, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25,
] as const;

/** A fast pointer plays these steps up the scale in turn: root, third, fifth, octave. */
export const ARPEGGIO = [0, 2, 4, 7] as const;

export const SOUND = {
  /** How loud it gets, and how long it takes to come and to go, in seconds. */
  level: 0.18,
  silent: 0.0001,
  /** A new instrument starts from here: it is heard a little sooner than from silence. */
  starts: 0.001,
  fades: 5,
  /** It goes when the pointer has rested this long, in milliseconds. */
  rests: 2000,
  /** The second voice: a fifth above the first, a little sharp. */
  fifth: 1.498,
  detune: 8,
  /** Pointer speeds, in pixels a millisecond: an arpeggio above, none again below, chaos above. */
  arpeggioAbove: 0.6,
  arpeggioBelow: 0.2,
  chaosAbove: 2.8,
  /** An arpeggio's note changes every so many milliseconds. */
  arpeggioEvery: 140,
  /** In chaos each note is off by up to this many Hz either way. */
  jitter: 20,
  /** The filter: its resonance, calm and in chaos. */
  resonance: 4.5,
  chaosResonance: 18,
  /** What sweeps the filter: its depth in Hz, and its speed in chaos, in Hz. */
  wobble: 30,
  chaosWobble: 15,
  /** The flanger: its delay and sweep in seconds, its sweep's speeds in Hz, its feedback. */
  delay: 0.005,
  sweep: 0.003,
  sweepCalm: 0.35,
  sweepFast: 1.5,
  feedback: 0.45,
  chaosFeedback: 0.85,
  /** How hard the sound is driven in chaos (`distortionCurve`). */
  drive: 350,
} as const;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** The note under the pointer at a share `x` of the window's width: the scale from left to right. */
export function noteAt(x: number): number {
  const index = Math.min(Math.floor(clamp(x) * SCALE.length), SCALE.length - 1);
  return SCALE[index] ?? SCALE[0];
}

/** The note of an arpeggio's `step` at `x`: its root is under the pointer, lower in the scale. */
export function arpeggioNote(x: number, step: number): number {
  const root = Math.floor(clamp(x) * (SCALE.length - ARPEGGIO.length));
  const offset = ARPEGGIO[step % ARPEGGIO.length] ?? 0;
  return SCALE[Math.min(SCALE.length - 1, Math.max(0, root + offset))] ?? SCALE[0];
}

/** Where the sound stands between the ears at `x`: left to right, not all the way. */
export function panAt(x: number): number {
  return clamp(x) * 1.6 - 0.8;
}

/** How open the filter is at a share `y` down the window, in Hz: brightest at the top. */
export function cutoffAt(y: number): number {
  const up = 1 - clamp(y);
  return 150 + up * up * 2250;
}

/** How fast the filter is swept at `y`, in Hz: fastest at the top. */
export function wobbleAt(y: number): number {
  return 0.5 + (1 - clamp(y)) * 6;
}

/**
 * The curve that drives the sound in chaos, for a WaveShaper: the original's, sample
 * for sample.
 *
 * @param samples How many points it has; the original has 44100.
 */
export function distortionCurve(
  amount: number = SOUND.drive,
  samples = 44100,
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(samples);
  const degree = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * degree) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}
