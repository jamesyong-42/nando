import { describe, expect, it } from 'vitest';
import { acrossAndDown, Level, pictureSway, SWAY } from './sway';

const FRAME = 1 / 60;

describe('the level', () => {
  it('is however the phone is held', () => {
    const level = new Level();
    expect(level.read({ x: 12, y: 50 }, 0)).toEqual({ x: 0, y: 0 });
  });

  it('counts a tilt from there, up to a full one', () => {
    const level = new Level();
    level.read({ x: 0, y: 50 }, 0);
    const tilted = level.read({ x: SWAY.full / 2, y: 50 }, FRAME);
    expect(tilted.x).toBeCloseTo(0.5, 1);
    expect(tilted.y).toBeCloseTo(0);
    expect(level.read({ x: 30, y: 20 }, FRAME)).toEqual({ x: 1, y: -1 });
  });

  it('is learnt anew when the phone is held another way for a while', () => {
    const level = new Level();
    level.read({ x: 0, y: 50 }, 0);
    let tilted = level.read({ x: 10, y: 50 }, FRAME);
    expect(tilted.x).toBeGreaterThan(0.5);
    for (let time = 0; time < 6 * SWAY.settles; time += FRAME) {
      tilted = level.read({ x: 10, y: 50 }, FRAME);
    }
    expect(Math.abs(tilted.x)).toBeLessThan(0.05);
  });

  it('leaves a trembling hand alone', () => {
    const level = new Level();
    const first = level.read({ x: 0, y: 50 }, 0);
    expect(level.read({ x: 0.1, y: 50.1 }, FRAME)).toBe(first);
  });

  it('starts afresh where the angles jump: a phone turned over', () => {
    const level = new Level();
    level.read({ x: 80, y: 89 }, 0);
    expect(level.read({ x: -80, y: 91 }, FRAME)).toEqual({ x: 0, y: 0 });
  });
});

describe('the reading', () => {
  it('is turned with the screen', () => {
    expect(acrossAndDown(50, 10, 0)).toEqual({ x: 10, y: 50 });
    expect(acrossAndDown(50, 10, 90)).toEqual({ x: 50, y: -10 });
    expect(acrossAndDown(50, 10, 270)).toEqual({ x: -50, y: 10 });
    expect(acrossAndDown(50, 10, -90)).toEqual({ x: -50, y: 10 });
  });
});

describe('a picture in its frame', () => {
  it('always covers it, however strong the sway is set', () => {
    for (const strength of [0, 1, 2.5]) {
      const style = pictureSway({ x: 1, y: -1 }, 1, strength);
      const spare = (Number(style['--tilt-zoom']) - 1) / 2;
      for (const shift of [style['--tilt-shift-x'], style['--tilt-shift-y']]) {
        expect(Math.abs(Number.parseFloat(shift)) / 100).toBeLessThanOrEqual(spare + 1e-9);
      }
    }
  });

  it('is as the page has it before the sway has come in', () => {
    expect(pictureSway({ x: 1, y: 1 }, 0)).toMatchObject({
      '--tilt-shift-x': '0.000%',
      '--tilt-zoom': '1.0000',
    });
  });
});
