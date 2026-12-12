import { describe, expect, it } from 'vitest';
import { Drag, DRAG_LIMIT } from './drag';

const FRAME = 1 / 60;
const SIDE = 400;

/** Moves the pointer over the frame's centre at `speed` px/s for `seconds`. */
function sweep(drag: Drag, speedX: number, speedY: number, seconds: number) {
  const pulls: number[] = [];
  for (let time = 0; time < seconds - 1e-9; time += FRAME) {
    drag.step({ x: 0.5, y: 0.5 }, speedX, speedY, SIDE, FRAME);
    pulls.push(Math.hypot(drag.pullX, drag.pullY));
  }
  return pulls;
}

/** Lets go for `seconds` and returns the horizontal pull at each frame. */
function release(drag: Drag, seconds: number) {
  const pulls: number[] = [];
  for (let time = 0; time < seconds - 1e-9; time += FRAME) {
    drag.step(undefined, 0, 0, SIDE, FRAME);
    pulls.push(drag.pullX);
  }
  return pulls;
}

describe('Drag', () => {
  it('starts at rest', () => {
    const drag = new Drag();
    expect(drag.resting).toBe(true);
    expect([drag.pullX, drag.pullY]).toEqual([0, 0]);
  });

  it('pulls the picture the way the pointer moves', () => {
    const drag = new Drag();
    sweep(drag, 600, -300, 0.3);
    expect(drag.pullX).toBeGreaterThan(5);
    expect(drag.pullY).toBeLessThan(-2);
    expect(drag.resting).toBe(false);
  });

  it('remembers where the pointer held it', () => {
    const drag = new Drag();
    drag.step({ x: 0.2, y: 0.9 }, 100, 0, SIDE, FRAME);
    drag.step(undefined, 0, 0, SIDE, FRAME);
    expect([drag.x, drag.y]).toEqual([0.2, 0.9]);
  });

  it('never asks for more than its limit, however fast the pointer', () => {
    const drag = new Drag();
    const pulls = sweep(drag, 50_000, 0, 2);
    // The spring swings past the limit before settling on it.
    expect(Math.max(...pulls)).toBeLessThan(SIDE * DRAG_LIMIT * 1.4);
    expect(pulls.at(-1)).toBeCloseTo(SIDE * DRAG_LIMIT, 0);
  });

  it('is pulled a share as far as it is told, limit and all', () => {
    const plain = new Drag();
    const strong = new Drag();
    const off = new Drag();
    for (let time = 0; time < 2; time += FRAME) {
      plain.step({ x: 0.5, y: 0.5 }, 50_000, 0, SIDE, FRAME);
      strong.step({ x: 0.5, y: 0.5 }, 50_000, 0, SIDE, FRAME, 2);
      off.step({ x: 0.5, y: 0.5 }, 50_000, 0, SIDE, FRAME, 0);
    }
    expect(strong.pullX).toBeCloseTo(plain.pullX * 2, 1);
    expect(off.pullX).toBe(0);
  });

  it('swings back less far with less bounce, and not at all with none', () => {
    const farthest = (bounce: number) => {
      const drag = new Drag();
      for (let time = 0; time < 0.5; time += FRAME) {
        drag.step({ x: 0.5, y: 0.5 }, 2_000, 0, SIDE, FRAME, 1, bounce);
      }
      let lowest = 0;
      for (let time = 0; time < 2; time += FRAME) {
        drag.step(undefined, 0, 0, SIDE, FRAME, 1, bounce);
        lowest = Math.min(lowest, drag.pullX);
      }
      return -lowest;
    };
    expect(farthest(2)).toBeGreaterThan(farthest(1));
    expect(farthest(1)).toBeGreaterThan(farthest(0.5));
    expect(farthest(0)).toBeLessThan(0.01);
  });

  it('swings back past rest when let go, then rests exactly', () => {
    const drag = new Drag();
    sweep(drag, 800, 0, 0.5);
    const after = release(drag, 3);
    expect(Math.min(...after)).toBeLessThan(-1);
    expect(drag.resting).toBe(true);
    expect([drag.pullX, drag.pullY]).toEqual([0, 0]);
  });

  it('is not at rest while the pointer still moves', () => {
    const drag = new Drag();
    sweep(drag, 30, 0, 5);
    expect(drag.resting).toBe(false);
  });
});
