import { describe, expect, it } from 'vitest';
import { MAGNIFY } from '../../webgl/scenes/text/loupe';
import { atRest, letterPose, type Grip, type Lens } from './jelly';

const noLens: Lens = { x: 0, y: 0, reach: 42, strength: 0 };
const noGrip: Grip = { x: 0, y: 0, pullX: 0, pullY: 0, hold: 18 };

describe('a letter left alone', () => {
  it('is drawn as it is', () => {
    const pose = letterPose({ x: 30, y: 4 }, noLens, noGrip);
    expect([pose.a, pose.d]).toEqual([1, 1]);
    for (const none of [pose.b, pose.c, pose.x, pose.y, pose.weight]) expect(none).toBeCloseTo(0);
    expect(atRest(pose)).toBe(true);
  });

  it('is left alone outside the lens and the grip', () => {
    const lens = { ...noLens, strength: 1 };
    const grip = { ...noGrip, pullX: 5, pullY: 3 };
    expect(atRest(letterPose({ x: 400, y: 0 }, lens, grip))).toBe(true);
  });
});

describe('a letter under the lens', () => {
  const lens: Lens = { x: 100, y: 10, reach: 42, strength: 1 };

  it('grows and puts on weight at its middle, as the scenes’ loupe does', () => {
    const pose = letterPose({ x: 100, y: 10 }, lens, noGrip);
    expect(pose.a).toBeCloseTo(1 + MAGNIFY);
    expect(pose.d).toBeCloseTo(1 + MAGNIFY);
    expect(pose.weight).toBe(1);
    expect(pose.x).toBeCloseTo(0);
  });

  it('moves aside to make room, away from the lens', () => {
    const right = letterPose({ x: 112, y: 10 }, lens, noGrip);
    const left = letterPose({ x: 88, y: 10 }, lens, noGrip);
    expect(right.x).toBeGreaterThan(0);
    expect(left.x).toBeCloseTo(-right.x);
    expect(right.y).toBeCloseTo(0);
  });

  it('gives up a little of its size towards the lens’s edge', () => {
    const pose = letterPose({ x: 130, y: 10 }, lens, noGrip);
    expect(pose.a).toBeLessThan(1);
    expect(pose.a).toBeGreaterThan(0.9);
    expect(pose.weight).toBeLessThan(0.5);
  });

  it('does as much as the lens has come', () => {
    const half = letterPose({ x: 100, y: 10 }, { ...lens, strength: 0.5 }, noGrip);
    expect(half.a).toBeCloseTo(1 + MAGNIFY / 2);
    expect(half.weight).toBeCloseTo(0.5);
  });

  it('shrinks under a lens pressed in', () => {
    const pose = letterPose({ x: 100, y: 10 }, { ...lens, strength: -0.5 }, noGrip);
    expect(pose.a).toBeLessThan(1);
    expect(pose.weight).toBe(0);
  });
});

describe('a letter in the grip', () => {
  const grip: Grip = { x: 50, y: 0, pullX: 6, pullY: -2, hold: 18 };

  it('goes all the way with the pull where it is held, unbent', () => {
    const pose = letterPose({ x: 50, y: 0 }, noLens, grip);
    expect(pose.x).toBeCloseTo(6);
    expect(pose.y).toBeCloseTo(-2);
    expect(pose.a).toBeCloseTo(1);
    expect(pose.c).toBeCloseTo(0);
  });

  it('goes less far the further off it lies', () => {
    const near = letterPose({ x: 60, y: 0 }, noLens, grip);
    const far = letterPose({ x: 80, y: 0 }, noLens, grip);
    expect(near.x).toBeLessThan(6);
    expect(far.x).toBeLessThan(near.x);
    expect(far.x).toBeGreaterThan(0);
  });

  it('is squeezed ahead of the pull and stretched behind it', () => {
    expect(letterPose({ x: 62, y: 0 }, noLens, grip).a).toBeLessThan(1);
    expect(letterPose({ x: 38, y: 0 }, noLens, grip).a).toBeGreaterThan(1);
  });

  it('leans when it is pulled sideways from above or below', () => {
    const pose = letterPose({ x: 50, y: 10 }, noLens, grip);
    expect(pose.c).toBeLessThan(0);
    expect(letterPose({ x: 50, y: -10 }, noLens, grip).c).toBeCloseTo(-pose.c);
  });
});
