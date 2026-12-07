import { describe, expect, it } from 'vitest';
import {
  ACROSS,
  allArrived,
  DURATION,
  letterStart,
  LINE_GAP,
  progress,
  SEEN,
  startLines,
  TRIGGER,
  WAITING,
} from './arrival';

describe('startLines', () => {
  it('starts a waiting line once its baseline is far enough into the window', () => {
    const starts = [WAITING, WAITING];
    const latest = startLines(starts, [1000 * TRIGGER - 1, 1000 * TRIGGER + 1], 1000, 5, SEEN);
    expect(starts).toEqual([5, WAITING]);
    expect(latest).toBe(5);
  });

  it('starts lines that come into view together one after another', () => {
    const starts = [WAITING, WAITING, WAITING];
    const latest = startLines(starts, [100, 200, 300], 1000, 5, SEEN);
    expect(starts[0]).toBe(5);
    expect(starts[1]).toBeCloseTo(5 + LINE_GAP);
    expect(starts[2]).toBeCloseTo(5 + 2 * LINE_GAP);
    expect(latest).toBe(starts[2]);
  });

  it('carries on from the latest start on the page, in another block too', () => {
    const starts = [WAITING];
    startLines(starts, [100], 1000, 5, 5.05);
    expect(starts[0]).toBeCloseTo(5.05 + LINE_GAP);
  });

  it('does not go back to a start long past', () => {
    const starts = [WAITING];
    expect(startLines(starts, [100], 1000, 9, 5)).toBe(9);
  });

  it('counts a line that passed above the window unseen as there', () => {
    const starts = [WAITING, WAITING];
    const latest = startLines(starts, [-40, 2000], 1000, 5, 1);
    expect(starts).toEqual([SEEN, WAITING]);
    expect(latest).toBe(1);
  });

  it('leaves lines alone that have started or are there', () => {
    const starts = [SEEN, 3];
    startLines(starts, [100, 200], 1000, 5, 3);
    expect(starts).toEqual([SEEN, 3]);
  });
});

describe('letterStart', () => {
  it('runs from the left end of the text to the right', () => {
    expect(letterStart(10, 100, 100, 500)).toBe(10);
    expect(letterStart(10, 300, 100, 500)).toBeCloseTo(10 + ACROSS / 2);
    expect(letterStart(10, 500, 100, 500)).toBeCloseTo(10 + ACROSS);
    expect(letterStart(10, 900, 100, 500)).toBeCloseTo(10 + ACROSS);
  });

  it('keeps a line that is there, or waiting, as it is', () => {
    expect(letterStart(SEEN, 300, 100, 500)).toBe(SEEN);
    expect(letterStart(WAITING, 300, 100, 500)).toBe(WAITING);
  });

  it('copes with text of no width', () => {
    expect(letterStart(10, 100, 100, 100)).toBe(10);
  });
});

describe('progress and allArrived', () => {
  it('goes from 0 to 1 over a letter’s arrival', () => {
    expect(progress(10, 9)).toBe(0);
    expect(progress(10, 10 + DURATION / 2)).toBeCloseTo(0.5);
    expect(progress(10, 10 + DURATION * 2)).toBe(1);
    expect(progress(SEEN, 0)).toBe(1);
    expect(progress(WAITING, 1000)).toBe(0);
  });

  it('is done when the last letter of the last line is', () => {
    const starts = [SEEN, 10];
    expect(allArrived(starts, 10 + ACROSS + DURATION - 0.01)).toBe(false);
    expect(allArrived(starts, 10 + ACROSS + DURATION)).toBe(true);
    expect(allArrived([SEEN, WAITING], 1000)).toBe(false);
    expect(allArrived([], 0)).toBe(true);
  });
});
