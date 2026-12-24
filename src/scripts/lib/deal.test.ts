import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { deal } from './deal';

const sorted = (numbers: number[]) => numbers.toSorted((a, b) => a - b);
const seeds = Array.from({ length: 2000 }, (_, at) => 1 + at * 499_979);

describe('the gallery’s deal', () => {
  it('deals every card and every corner once', () => {
    for (const seed of seeds) {
      const { cards, corners } = deal(17, seed);
      expect(sorted(cards)).toEqual(Array.from({ length: 17 }, (_, at) => at));
      expect(sorted(corners)).toEqual(sorted(cards));
    }
  });

  it('gives the same deal for the same seed, and another for another', () => {
    expect(deal(17, 12345)).toEqual(deal(17, 12345));
    expect(deal(17, 12345)).not.toEqual(deal(17, 12346));
  });

  it('brings every project to the first place about as often as any other', () => {
    const first = new Map<number, number>();
    for (const seed of seeds) {
      const at = deal(17, seed).cards[0] ?? -1;
      first.set(at, (first.get(at) ?? 0) + 1);
    }
    expect(first.size).toBe(17);
    for (const times of first.values()) {
      expect(times).toBeGreaterThan(70);
      expect(times).toBeLessThan(170);
    }
  });

  it('does not tie the corners to the cards', () => {
    const together = seeds.filter((seed) => {
      const { cards, corners } = deal(17, seed);
      return cards[0] === corners[0];
    });
    expect(together.length).toBeLessThan(200);
    expect(together.length).toBeGreaterThan(50);
  });

  it('deals a gallery of one card, and of none', () => {
    expect(deal(1, 5)).toEqual({ cards: [0], corners: [0] });
    expect(deal(0, 5)).toEqual({ cards: [], corners: [] });
  });

  it('stands on its own, for the page to carry it as text', () => {
    // What Home.astro writes into the page is the function’s own text.
    const copied: unknown = runInNewContext(`JSON.stringify((${deal.toString()})(17, 99))`);
    expect(copied).toBe(JSON.stringify(deal(17, 99)));
  });
});
