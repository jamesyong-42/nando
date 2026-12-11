import { describe, expect, it } from 'vitest';
import { along, clock, keyAction, KEY_STEP, loadedTo, pressed, spoken } from './player';

describe('a press on a player', () => {
  const ambient = { started: true, playing: true, sound: false };
  const heard = { started: true, playing: true, sound: true };

  it('turns the sound on first, on a video that plays by itself', () => {
    expect(pressed(ambient, 'picture')).toEqual({ play: true, sound: true });
  });

  it('pauses and plays once the sound is on', () => {
    expect(pressed(heard, 'picture')).toEqual({ play: false });
    expect(pressed({ ...heard, playing: false }, 'picture')).toEqual({ play: true });
  });

  it('starts a video that waits with its sound, whatever is pressed', () => {
    const waiting = { started: false, playing: false, sound: false };
    expect(pressed(waiting, 'picture')).toEqual({ play: true, sound: true });
    expect(pressed(waiting, 'play')).toEqual({ play: true, sound: true });
  });

  it('lets the play button pause a silent video without touching its sound', () => {
    expect(pressed(ambient, 'play')).toEqual({ play: false });
    expect(pressed({ ...ambient, playing: false }, 'play')).toEqual({ play: true });
  });

  it('lets the sound button turn the sound on and off', () => {
    expect(pressed(ambient, 'sound')).toEqual({ sound: true, play: true });
    expect(pressed(heard, 'sound')).toEqual({ sound: false });
    // Asked for on a paused video, the sound has to be heard.
    expect(pressed({ ...ambient, playing: false }, 'sound')).toEqual({ sound: true, play: true });
  });
});

describe('a time', () => {
  it('is written as a clock', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(7.9)).toBe('0:07');
    expect(clock(133.61)).toBe('2:13');
    expect(clock(3723)).toBe('1:02:03');
    expect(clock(Number.NaN)).toBe('0:00');
    expect(clock(-3)).toBe('0:00');
  });

  it('is read out in words', () => {
    expect(spoken(1)).toBe('1 second');
    expect(spoken(42)).toBe('42 seconds');
    expect(spoken(60)).toBe('1 minute');
    expect(spoken(133.61)).toBe('2 minutes 13 seconds');
    expect(spoken(Number.POSITIVE_INFINITY)).toBe('0 seconds');
  });

  it('is a part of the length', () => {
    expect(along(30, 120)).toBe(0.25);
    expect(along(130, 120)).toBe(1);
    expect(along(30, Number.NaN)).toBe(0);
    expect(along(30, 0)).toBe(0);
  });
});

describe('how far a video is loaded', () => {
  it('is the end of the range it plays in', () => {
    expect(loadedTo([[0, 30]], 10, 120)).toBe(0.25);
  });

  it('runs on through ranges that touch', () => {
    expect(
      loadedTo(
        [
          [0, 30],
          [30.04, 60],
        ],
        10,
        120,
      ),
    ).toBe(0.5);
  });

  it('stops at a gap, and ignores what lies before', () => {
    expect(
      loadedTo(
        [
          [0, 20],
          [40, 60],
          [90, 120],
        ],
        45,
        120,
      ),
    ).toBe(0.5);
  });

  it('is where it plays when nothing is loaded there', () => {
    expect(loadedTo([], 30, 120)).toBe(0.25);
  });
});

describe('the keys of a player', () => {
  it('are those of the large film sites', () => {
    expect(keyAction('k')).toEqual({ kind: 'toggle' });
    expect(keyAction('K')).toEqual({ kind: 'toggle' });
    expect(keyAction('m')).toEqual({ kind: 'sound' });
    expect(keyAction('f')).toEqual({ kind: 'full' });
    expect(keyAction('ArrowLeft')).toEqual({ kind: 'seek', by: -KEY_STEP });
    expect(keyAction('ArrowRight')).toEqual({ kind: 'seek', by: KEY_STEP });
    expect(keyAction('Home')).toEqual({ kind: 'to', part: 0 });
    expect(keyAction('End')).toEqual({ kind: 'to', part: 1 });
  });

  it('leave every other key alone, Space among them', () => {
    expect(keyAction(' ')).toBeUndefined();
    expect(keyAction('Enter')).toBeUndefined();
    expect(keyAction('Tab')).toBeUndefined();
  });
});
