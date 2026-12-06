import { afterEach, describe, expect, it, vi } from 'vitest';
import { decide, hasWebGPU, type Environment } from './capabilities';

const capable: Environment = {
  override: undefined,
  reducedMotion: false,
  forcedColors: false,
  saveData: false,
  finePointer: true,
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

  it('keeps mouse-only scenes off touch screens', () => {
    expect(decide({ ...capable, finePointer: false }, { finePointer: true })).toEqual({
      run: false,
      reason: 'needs a mouse or trackpad',
    });
    expect(decide({ ...capable, finePointer: false })).toEqual({ run: true });
  });

  it('lets ?webgl=on override preferences but not missing hardware', () => {
    const forced = { ...capable, override: 'on' as const, reducedMotion: true, saveData: true };
    expect(decide(forced, { finePointer: true })).toEqual({ run: true });
    expect(decide({ ...forced, gpu: false })).toEqual({
      run: false,
      reason: 'no WebGPU or WebGL 2',
    });
  });
});

describe('hasWebGPU', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is false without the API', async () => {
    vi.stubGlobal('navigator', {});
    await expect(hasWebGPU()).resolves.toBe(false);
  });

  it('is false when the browser finds no adapter, as in headless Chromium', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: () => Promise.resolve(null) } });
    await expect(hasWebGPU()).resolves.toBe(false);
  });

  it('is false when asking for an adapter fails', async () => {
    vi.stubGlobal('navigator', {
      gpu: { requestAdapter: () => Promise.reject(new Error('lost')) },
    });
    await expect(hasWebGPU()).resolves.toBe(false);
  });

  it('is true with an adapter', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: () => Promise.resolve({}) } });
    await expect(hasWebGPU()).resolves.toBe(true);
  });
});
