import { describe, expect, it } from 'vitest';
import { readTune, strengthIn } from './tuning';

describe('the strengths a page names', () => {
  it('are 1 where it names none', () => {
    expect(strengthIn(readTune(undefined), 'drift')).toBe(1);
    expect(strengthIn(readTune(''), 'drift')).toBe(1);
    expect(strengthIn(readTune('{"tilt":2}'), 'drift')).toBe(1);
  });

  it('are what it says', () => {
    const tune = readTune('{"tilt":2,"flex":0}');
    expect(strengthIn(tune, 'tilt')).toBe(2);
    expect(strengthIn(tune, 'flex')).toBe(0);
  });

  it('are 1 for anything that is not a strength', () => {
    expect(strengthIn(readTune('not json'), 'tilt')).toBe(1);
    expect(strengthIn(readTune('[2]'), 'tilt')).toBe(1);
    expect(strengthIn(readTune('{"tilt":"2"}'), 'tilt')).toBe(1);
    expect(strengthIn(readTune('{"tilt":-1}'), 'tilt')).toBe(1);
    expect(strengthIn(readTune('{"tilt":null}'), 'tilt')).toBe(1);
  });
});
