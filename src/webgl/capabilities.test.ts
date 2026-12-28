import { describe, expect, it } from 'vitest';
import { decide, type Environment } from './capabilities';

const capable: Environment = {
  override: undefined,
  forceWebGL: false,
  reducedMotion: false,
  forcedColors: false,
  saveData: false,
  gpu: true,
};

describe('decide', () => {
  it('runs on a capable desktop browser', () => {
    expect(decide(capable)).toEqual({ run: true });
  });

  it.each([
    [{ reducedMotion: true }, 'prefers-reduced-motion'],
    [{ forcedColors: true }, 'forced-colors'],
    [{ saveData: true }, 'save-data'],
    [{ gpu: false }, 'no WebGPU or WebGL 2'],
    [{ override: 'off' as const }, 'disabled with ?webgl=off'],
  ])('respects %o', (change, reason) => {
    expect(decide({ ...capable, ...change })).toEqual({ run: false, reason });
  });

  it('lets ?webgl=on override preferences but not missing hardware', () => {
    const forced = { ...capable, override: 'on' as const, reducedMotion: true, saveData: true };
    expect(decide(forced)).toEqual({ run: true });
    expect(decide({ ...forced, gpu: false })).toEqual({
      run: false,
      reason: 'no WebGPU or WebGL 2',
    });
  });
});
