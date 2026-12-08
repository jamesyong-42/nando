import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The weights whose pictures were asked for, in order, and a way to let each one arrive. */
let asked: number[];
let arrive: ((ok?: boolean) => void)[];

const weightOf = (url: string) => Number(/space-grotesk-(\d+)/.exec(url)?.[1]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

beforeEach(() => {
  vi.resetModules();
  asked = [];
  arrive = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(weightOf(url));
    return new Promise<Response>((resolve) => {
      arrive.push((ok = true) => resolve(new Response('picture', { status: ok ? 200 : 500 })));
    });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('atlas files', () => {
  it('asks for one picture at a time, what is needed soonest first', async () => {
    const { atlasFiles } = await import('./files');
    void atlasFiles(700, 2);
    void atlasFiles(450, 1);
    void atlasFiles(400, 1);
    const first = atlasFiles(312, 0);
    await settle();
    expect(asked).toEqual([312]);
    arrive[0]?.();
    expect((await first).data.weight).toBe(312);
    await settle();
    expect(asked).toEqual([312, 450]);
    arrive[1]?.();
    await settle();
    arrive[2]?.();
    await settle();
    expect(asked).toEqual([312, 450, 400, 700]);
  });

  it('asks once, whoever asks, and a scene does not jump the queue', async () => {
    const { atlasFiles } = await import('./files');
    const early = atlasFiles(700, 2);
    void atlasFiles(312, 0);
    expect(atlasFiles(700)).toBe(early);
    await settle();
    expect(asked).toEqual([312]);
    arrive[0]?.();
    await settle();
    expect(asked).toEqual([312, 700]);
  });

  it('a scene that asks alone is served', async () => {
    const { atlasFiles } = await import('./files');
    const files = atlasFiles(400);
    await settle();
    arrive[0]?.();
    expect((await files).picture.size).toBeGreaterThan(0);
  });

  it('tries again after a failure, and goes on to the next picture', async () => {
    const { atlasFiles } = await import('./files');
    const failed = atlasFiles(312, 0);
    void atlasFiles(450, 1);
    await settle();
    arrive[0]?.(false);
    await expect(failed).rejects.toThrow('HTTP 500');
    await settle();
    expect(asked).toEqual([312, 450]);
    arrive[1]?.();
    void atlasFiles(312, 0);
    await settle();
    expect(asked).toEqual([312, 450, 312]);
  });

  it('knows which weights are baked', async () => {
    const { atlasFiles, hasAtlas } = await import('./files');
    expect([312, 400, 450, 700].every(hasAtlas)).toBe(true);
    expect(hasAtlas(350)).toBe(false);
    await expect(atlasFiles(350)).rejects.toThrow('no font atlas');
  });
});
