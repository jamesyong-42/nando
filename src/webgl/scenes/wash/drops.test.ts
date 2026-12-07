import { describe, expect, it } from 'vitest';
import { Drops } from './drops';

const thrown = { x: 100, y: 500, radius: 20, speedX: 0, speedY: -600, pullX: 0, pullY: 2400 };
const outside = () => -100;

describe('Drops', () => {
  it('flies on, is pulled back and shrinks', () => {
    const drops = new Drops(4);
    drops.add({ ...thrown, shrink: 10 });
    drops.step(0.1, outside);
    const [drop] = drops.drops;
    expect(drop?.y).toBeLessThan(500);
    expect(drop?.speedY).toBeCloseTo(-360);
    expect(drop?.radius).toBeCloseTo(19);
    for (let i = 0; i < 6; i++) drops.step(0.1, outside);
    expect(drops.drops[0]?.speedY).toBeGreaterThan(0);
  });

  it('goes once it has shrunk away', () => {
    const drops = new Drops(4);
    drops.add({ ...thrown, shrink: 100 });
    for (let i = 0; i < 10; i++) drops.step(0.02, outside);
    expect(drops.drops).toHaveLength(0);
  });

  it('sinks back into the wash, but not straight after leaving it', () => {
    const drops = new Drops(4);
    drops.add({ ...thrown, shrink: 0 });
    const deep = () => 60;
    drops.step(0.05, deep);
    expect(drops.drops).toHaveLength(1);
    drops.step(0.1, deep);
    expect(drops.drops).toHaveLength(0);
  });

  it('holds no more than it may', () => {
    const drops = new Drops(2);
    for (let i = 0; i < 5; i++) drops.add({ ...thrown, shrink: 0 });
    expect(drops.drops).toHaveLength(2);
    drops.clear();
    expect(drops.drops).toHaveLength(0);
  });
});
