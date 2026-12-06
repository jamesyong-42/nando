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
