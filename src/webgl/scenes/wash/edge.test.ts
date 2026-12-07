import { describe, expect, it } from 'vitest';
import { Edge, type EdgePhysics } from './edge';

const physics: EdgePhysics = { stiffness: 140, coupling: 900, damping: 5, limit: 120 };
const level = (points: number, value = 0) => Array.from({ length: points }, () => value);

describe('Edge', () => {
  it('starts flat and still', () => {
    const edge = new Edge(12, physics);
    expect(edge.settled).toBe(true);
    expect([...edge.offsets]).toEqual(level(12));
    expect(edge.at(0.4)).toBe(0);
  });

  it('rolls towards its targets, past them, and settles on them', () => {
    const edge = new Edge(12, physics);
    const targets = level(12, 40);
    let highest = 0;
    for (let i = 0; i < 600; i++) {
      edge.step(1 / 60, targets);
      highest = Math.max(highest, edge.offsets[5] ?? 0);
    }
    expect(highest).toBeGreaterThan(40);
    expect(edge.settled).toBe(true);
    expect(edge.offsets[5]).toBeCloseTo(40, 1);
  });

  it('carries a pull on one point to its neighbours', () => {
    const edge = new Edge(12, physics);
    const targets = level(12);
    targets[6] = 80;
    for (let i = 0; i < 30; i++) edge.step(1 / 60, targets);
    expect(edge.offsets[6]).toBeGreaterThan(edge.offsets[5] ?? 0);
    expect(edge.offsets[5]).toBeGreaterThan(edge.offsets[3] ?? 0);
    expect(edge.offsets[5]).toBeGreaterThan(0);
    expect(edge.settled).toBe(false);
  });

  it('never strays past its limit', () => {
    const edge = new Edge(8, physics);
    for (let i = 0; i < 200; i++) edge.step(1 / 60, level(8, 5000));
    for (const offset of edge.offsets) expect(Math.abs(offset)).toBeLessThanOrEqual(120);
  });

  it('survives a long stall', () => {
    const edge = new Edge(8, physics);
    edge.step(0.1, level(8, 30));
    for (const offset of edge.offsets) expect(Number.isFinite(offset)).toBe(true);
  });

  it('reads the curve through its points', () => {
    const edge = new Edge(5, { ...physics, coupling: 0 });
    const targets = [0, 10, 20, 30, 40];
    for (let i = 0; i < 900; i++) edge.step(1 / 60, targets);
    expect(edge.at(0)).toBeCloseTo(0, 1);
    expect(edge.at(0.25)).toBeCloseTo(10, 1);
    expect(edge.at(0.375)).toBeCloseTo(15, 1);
    expect(edge.at(1)).toBeCloseTo(40, 1);
    expect(edge.at(2)).toBeCloseTo(40, 1);
    expect(edge.least).toBeCloseTo(0, 1);
  });

  it('refuses physics it cannot integrate', () => {
    expect(() => new Edge(8, { ...physics, coupling: 20_000 })).toThrow(RangeError);
    expect(() => new Edge(1, physics)).toThrow(RangeError);
  });

  it('lies flat again after rest()', () => {
    const edge = new Edge(8, physics);
    edge.step(0.05, level(8, 30));
    edge.rest();
    expect(edge.settled).toBe(true);
    expect([...edge.offsets]).toEqual(level(8));
  });
});
