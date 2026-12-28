import { describe, expect, it } from 'vitest';
import { COLUMNS } from '../../lib/gallery';
import { isVideo, placeWorks } from '../../lib/works';
import { around, goesRound, shiftOf, takenBack, TURNS, within } from './works';

describe('where the works stand', () => {
  it('is on the gallery’s columns, a wide one over two of them', () => {
    const places = placeWorks([0.7, 1.8, 0.7, 1.8, 1, 0.5]);
    for (const { desktop } of places) expect(COLUMNS).toContain(desktop[0]);
    for (const { desktop, phone } of places) {
      expect(desktop[0] + desktop[1]).toBeLessThan(1024);
      expect(phone[0]).toBeGreaterThanOrEqual(20);
      expect(phone[0] + phone[1]).toBeLessThanOrEqual(300);
    }
    expect(places[1]?.desktop[1]).toBeGreaterThan(places[0]?.desktop[1] ?? 0);
    // Two of a kind that follow each other do not stand on the same column.
    expect(places[0]?.desktop[0]).not.toBe(places[2]?.desktop[0]);
    expect(places[1]?.desktop[0]).not.toBe(places[3]?.desktop[0]);
  });

  it('knows a video by its file', () => {
    expect(isVideo('/media/a.MP4')).toBe(true);
    expect(isVideo('/media/a.webp')).toBe(false);
  });
});

describe('the endless column', () => {
  it('counts about zero', () => {
    expect(around(0, 100)).toBe(0);
    expect(around(60, 100)).toBe(-40);
    expect(around(-260, 100)).toBe(40);
  });

  /** The works of a column as the window shows them: their top and foot, in pixels. */
  function seen(
    ratios: readonly number[],
    windowSize: readonly [number, number],
    unit: number,
    gap: number,
    scroll: number,
  ) {
    let top = 0;
    const works = placeWorks(ratios).map(({ desktop, phone, speed }, index) => {
      const across = (windowSize[0] > 700 ? desktop : phone)[1] * unit;
      const height = across / (ratios[index] ?? 1);
      const work = { top, height, speed };
      top += height + gap;
      return work;
    });
    const tallest = Math.max(...works.map(({ height }) => height));
    const length = goesRound(top, windowSize[1], tallest) ? top : undefined;
    return {
      length,
      works: works
        .map((work) => {
          const shift = shiftOf(
            work.top + work.height / 2,
            scroll,
            windowSize[1],
            work.speed,
            length,
          );
          const from = work.top + shift - (length === undefined ? scroll : 0);
          return { from, to: from + work.height };
        })
        .sort((a, b) => a.from - b.from),
    };
  }

  const many = [0.7, 1.8, 1, 0.56, 1.5, 0.8, 1.8, 0.7];
  it.each([
    ['desktop', [1440, 900], 1440 / 1024, 150 * (1440 / 1024)],
    ['a large window', [2560, 1300], 2.5, 150 * 2.5],
    ['a phone', [390, 844], 390 / 320, 100 * (390 / 320)],
  ] as const)('never lays one work over another: %s', (_, size, unit, gap) => {
    for (let scroll = 0; scroll < 12_000; scroll += 37) {
      const { works, length } = seen(many, size, unit, gap, scroll);
      expect(length).toBeDefined();
      const shown = works.filter(({ from, to }) => to > -200 && from < size[1] + 200);
      expect(shown.length).toBeGreaterThan(0);
      shown.slice(1).forEach(({ from }, index) => {
        expect(from - (shown[index]?.to ?? 0)).toBeGreaterThan(20);
      });
    }
  });

  it('shows the same after a whole turn, and is taken back by whole turns', () => {
    const { length = 0 } = seen(many, [1440, 900], 1.4, 210, 0);
    const near = (TURNS - 3) * length + 123;
    const back = takenBack(near, length);
    expect(back).toBeDefined();
    const turns = (near - (back ?? 0)) / length;
    expect(turns).toBeCloseTo(Math.round(turns));
    expect(takenBack(back ?? 0, length)).toBeUndefined();
    const now = seen(many, [1440, 900], 1.4, 210, near).works;
    const then = seen(many, [1440, 900], 1.4, 210, back ?? 0).works;
    now.forEach(({ from }, index) => {
      expect(from).toBeCloseTo(then[index]?.from ?? NaN, 3);
    });
  });

  it('does not go round where the works are few: the page has an end', () => {
    expect(seen([1.8], [1440, 900], 1.4, 210, 0).length).toBeUndefined();
    // The one in the window's middle is where the page has it.
    expect(shiftOf(450, 0, 900, 0.05)).toBe(0);
  });
});

it('fits a picture into the room there is', () => {
  const room = { left: 40, top: 100, width: 600, height: 400 };
  expect(within(room, 1)).toEqual({ left: 40, top: 100, width: 400, height: 400 });
  expect(within(room, 3)).toEqual({ left: 40, top: 200, width: 600, height: 200 });
});
