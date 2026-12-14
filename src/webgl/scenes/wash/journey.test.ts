import { describe, expect, it } from 'vitest';
import {
  amble,
  carriedBy,
  carriedSpan,
  drawnAt,
  turnedWindow,
  carryWay,
  Departure,
  edgeTravel,
  filmSpread,
  glide,
  PLAIN_LEADS,
  runwayProgress,
  spill,
  spillTime,
  sweep,
  FILL,
  filled,
  NO_FILL,
  titleFill,
} from './journey';

describe('runwayProgress', () => {
  it('is 0 above the runway and 1 at the end of the page', () => {
    expect(runwayProgress(0, 5000, 900)).toBe(0);
    expect(runwayProgress(4100, 5000, 900)).toBe(0);
    expect(runwayProgress(5000, 5000, 900)).toBe(1);
  });

  it('counts the last pixel as the end', () => {
    expect(runwayProgress(4999.5, 5000, 900)).toBe(1);
    expect(runwayProgress(4998, 5000, 900)).toBeLessThan(1);
  });

  it('runs evenly in between', () => {
    expect(runwayProgress(4550, 5000, 900)).toBeCloseTo(0.5);
  });

  it('is 0 without a runway', () => {
    expect(runwayProgress(5000, 5000, 0)).toBe(0);
  });
});

describe('edgeTravel', () => {
  it('starts out of sight and ends past the far side', () => {
    expect(edgeTravel(0, 900)).toBe(-PLAIN_LEADS.in);
    expect(edgeTravel(1, 900)).toBe(900 + PLAIN_LEADS.out);
    expect(edgeTravel(2, 900)).toBe(900 + PLAIN_LEADS.out);
  });

  it('moves faster than the page scrolls', () => {
    expect(edgeTravel(0.5, 900) - edgeTravel(0.4, 900)).toBeGreaterThan(90);
  });

  it('takes the leads it is given', () => {
    const leads = { in: 200, out: 320 };
    expect(edgeTravel(0, 900, leads)).toBe(-200);
    expect(edgeTravel(1, 900, leads)).toBe(1220);
    expect(edgeTravel(0.5, 900, leads)).toBeCloseTo(510);
  });
});

describe('glide', () => {
  it('starts and ends gently', () => {
    expect(glide(0)).toBe(0);
    expect(glide(1)).toBe(1);
    expect(glide(0.5)).toBeCloseTo(0.5);
    expect(glide(0.1)).toBeLessThan(0.02);
    expect(glide(0.9)).toBeGreaterThan(0.98);
    expect(glide(-1)).toBe(0);
    expect(glide(3)).toBe(1);
  });
});

describe('amble', () => {
  it('starts and ends gently, and is never as fast as a glide across the middle', () => {
    expect(amble(0)).toBe(0);
    expect(amble(1)).toBe(1);
    expect(amble(0.5)).toBeCloseTo(0.5);
    expect(amble(0.1)).toBeLessThan(0.05);
    expect(amble(0.55) - amble(0.45)).toBeLessThan(glide(0.55) - glide(0.45));
  });
});

describe('spill', () => {
  it('is fastest at the start and comes to rest at the end', () => {
    expect(spill(0)).toBe(0);
    expect(spill(1)).toBe(1);
    expect(spill(0.1)).toBeGreaterThan(0.11);
    expect(spill(1) - spill(0.9)).toBeLessThan(spill(0.1) - spill(0));
  });

  it('takes longer the further there is to go, and never no time at all', () => {
    expect(spillTime(6400)).toBeCloseTo(2);
    expect(spillTime(3200)).toBeCloseTo(1);
    expect(spillTime(10)).toBeGreaterThan(0.3);
  });
});

describe('filmSpread', () => {
  it('is nothing at either end and full in the middle', () => {
    expect(filmSpread(0)).toBe(0);
    expect(filmSpread(1)).toBeCloseTo(0);
    expect(filmSpread(0.5)).toBe(1);
  });
});

describe('Departure', () => {
  it('opens the next page once the visitor has scrolled to the end and the wash is ready', () => {
    const departure = new Departure();
    expect(departure.update(0, false)).toBe('wait');
    expect(departure.update(0.7, false)).toBe('wait');
    expect(departure.update(1, false)).toBe('wait');
    expect(departure.update(1, true)).toBe('go');
    expect(departure.update(1, true)).toBe('wait');
  });

  it('does not wait for the last of the scroll', () => {
    const departure = new Departure();
    expect(departure.update(0.5, true)).toBe('wait');
    expect(departure.update(0.85, true)).toBe('wait');
    expect(departure.update(0.92, true)).toBe('go');
  });

  it('sends a page that opens at its end back to the start of the runway', () => {
    const departure = new Departure();
    expect(departure.update(1, true)).toBe('back');
    expect(departure.update(0.8, false)).toBe('back');
    expect(departure.update(0, false)).toBe('wait');
    expect(departure.update(1, true)).toBe('go');
  });

  it('starts over when the page is shown again', () => {
    const departure = new Departure();
    departure.update(0, false);
    expect(departure.update(1, true)).toBe('go');
    departure.reset();
    expect(departure.update(1, true)).toBe('back');
    expect(departure.update(0.2, false)).toBe('wait');
    expect(departure.update(1, true)).toBe('go');
  });
});

describe('titleFill', () => {
  // A heading of two lines at 180 pixels, set from 260 across and 86 down a window of
  // 1440 by 810; its longest line is 900 pixels long.
  const box = { left: 260, top: 86, width: 1154, height: 342 };
  const fill = titleFill(1440, 810, box, 262, 1162, 180);
  const margin = Math.round(FILL.margin * 1440);

  it('stretches the lettering from side to side and from top to bottom', () => {
    expect(fill.wide).toBeCloseTo((1440 - 2 * margin) / 900);
    // Its capitals start a little below the box's top and end a little above its foot.
    const top = 86 + FILL.above * 180;
    const foot = 86 + 342 - FILL.below * 180;
    expect(fill.tall).toBeCloseTo((810 - 2 * margin) / (foot - top));
    // Stretched about the box's corner and moved, they stand a margin inside the window.
    const across = (x: number) => box.left + (x - box.left) * fill.wide + fill.x;
    const down = (y: number) => box.top + (y - box.top) * fill.tall + fill.y;
    expect(across(262)).toBeCloseTo(margin);
    expect(across(1162)).toBeCloseTo(1440 - margin);
    expect(down(top)).toBeCloseTo(margin);
    expect(down(foot)).toBeCloseTo(810 - margin);
  });

  it('never makes a heading smaller, and leaves one without lettering alone', () => {
    expect(titleFill(600, 300, box, 262, 1162, 180)).toMatchObject({ wide: 1, tall: 1 });
    expect(titleFill(1440, 810, box, Infinity, -Infinity, 180)).toBe(NO_FILL);
  });

  it('goes home evenly, in whole pixels', () => {
    expect(filled(fill, 0)).toEqual(NO_FILL);
    const half = filled(fill, 0.5, 2);
    expect(half.wide).toBeCloseTo(1 + (fill.wide - 1) / 2, 4);
    expect(half.tall).toBeCloseTo(1 + (fill.tall - 1) / 2, 4);
    expect(Number.isInteger(half.x * 2)).toBe(true);
    expect(Number.isInteger(half.y * 2)).toBe(true);
    expect(filled(fill, 3)).toEqual(filled(fill, 1));
  });
});

describe('a turned heading', () => {
  // A phone's heading at 79 pixels, in a box 612 long and 146 high whose middle is at
  // 197, 400 of a window of 390 by 664. Its longest line is 428 pixels long.
  const box = { left: -109, top: 327, width: 612, height: 146 };
  const middle = { x: 197, y: 400 };
  const size = 79;
  const fill = titleFill(390, 664, box, -109, 319, size, true);
  const margin = Math.round(FILL.margin * 390);
  /** Where a point of the unturned heading is in the window: carried, then turned about the box's middle. */
  const seen = (x: number, y: number, now = fill) => {
    const carriedX = box.left + (x - box.left) * now.wide + now.x;
    const carriedY = box.top + (y - box.top) * now.tall + now.y;
    return { x: middle.x - (carriedY - middle.y), y: middle.y + (carriedX - middle.x) };
  };

  it('sees the window turned the other way', () => {
    const room = turnedWindow(box, 390, 664);
    expect(room).toEqual({ x: -203, y: 207, width: 664, height: 390 });
  });

  it('fills the window down its length, its first line at the right', () => {
    const top = box.top + FILL.above * size;
    const foot = box.top + box.height - FILL.below * size;
    const start = seen(-109, top);
    const end = seen(319, foot);
    expect(start.y).toBeCloseTo(margin);
    expect(start.x).toBeCloseTo(390 - margin);
    expect(end.y).toBeCloseTo(664 - margin);
    expect(end.x).toBeCloseTo(margin);
  });

  it('reaches down the window as far as its box is long', () => {
    expect(carriedSpan(box, NO_FILL, true)).toEqual({ top: 94, foot: 706 });
    const span = carriedSpan(box, fill, true);
    expect(span.top).toBeCloseTo(seen(box.left, box.top).y);
    expect(span.foot).toBeCloseTo(seen(box.left + box.width, box.top).y);
    // Unturned, it is the box's own top and foot, stretched about its corner.
    expect(carriedSpan(box, NO_FILL)).toEqual({ top: 327, foot: 473 });
  });

  it('is drawn by the canvas where the page lays it out', () => {
    // The canvas stretches what it read about the camera's corner, turns it and moves it.
    const draws = (x: number, y: number) => {
      const at = drawnAt(box, fill, true);
      return { x: at.x - y * fill.tall, y: at.y + x * fill.wide };
    };
    for (const [x, y] of [
      [-109, 327],
      [319, 400],
      [503, 473],
    ] as const) {
      expect(draws(x, y).x).toBeCloseTo(seen(x, y).x);
      expect(draws(x, y).y).toBeCloseTo(seen(x, y).y);
    }
    // Unturned, as before: stretched about the box's corner and moved.
    const plain = { x: 12, y: -30, wide: 2, tall: 3 };
    expect(drawnAt(box, plain)).toEqual({ x: -109 * -1 + 12, y: 327 * -2 - 30 });
  });
});

describe('sweep', () => {
  it('goes from one end to the other, always onwards', () => {
    expect(sweep(0)).toBe(0);
    expect(sweep(1)).toBeCloseTo(1, 10);
    for (let time = 0.02; time <= 1; time += 0.02) {
      expect(sweep(time)).toBeGreaterThan(sweep(time - 0.02));
    }
  });

  it('is under way at once, where an amble has hardly started', () => {
    expect(sweep(0.1)).toBeGreaterThan(8 * amble(0.1));
  });

  it('is quickest early and still moving at the end', () => {
    const speed = (time: number) => (sweep(time + 0.01) - sweep(time - 0.01)) / 0.02;
    expect(speed(0.2)).toBeGreaterThan(speed(0.6));
    expect(speed(0.6)).toBeGreaterThan(speed(0.95));
    expect(speed(0.98)).toBeGreaterThan(0.2);
  });
});

describe('the heading the wash takes with it', () => {
  // A window 900 deep; a heading of two lines that waits with its foot 620 down and
  // belongs with its top 85 down: 193 further up.
  const way = carryWay(900 - 620, 900 - 85, 193, 130, 170);

  it('starts as the edge comes up to its foot and is home once the edge is past its top', () => {
    expect(way).toEqual({ from: 150, to: 985 });
    expect(carriedBy(-400, way)).toBe(0);
    expect(carriedBy(150, way)).toBe(0);
    expect(carriedBy(985, way)).toBe(1);
    expect(carriedBy(1200, way)).toBe(1);
  });

  it('goes as the edge goes: on when it goes on, and nowhere when it stands', () => {
    for (let travel = 160; travel <= 985; travel += 15) {
      expect(carriedBy(travel, way)).toBeGreaterThan(carriedBy(travel - 15, way));
    }
    expect(carriedBy(500, way)).toBe(carriedBy(500, way));
  });

  it('is taken up quickly and set down slowly', () => {
    const middle = (way.from + way.to) / 2;
    expect(carriedBy(middle, way)).toBeGreaterThan(0.6);
    expect(carriedBy(way.from + 20, way)).toBeLessThan(0.01);
    expect(1 - carriedBy(way.to - 60, way)).toBeLessThan(0.01);
  });

  it('never goes faster than the edge, however far it has to go', () => {
    for (const drop of [20, 193, 280, 600]) {
      // A heading of one line, in a window that is tall for it.
      const far = carryWay(300, 300 + drop + 170, drop, 100, 110);
      for (let travel = far.from; travel < far.to; travel += 2) {
        const gain = drop * (carriedBy(travel + 2, far) - carriedBy(travel, far));
        expect(gain).toBeLessThanOrEqual(2);
      }
    }
  });

  it('makes room for a heading with far to go', () => {
    const far = carryWay(300, 500, 600, 100, 110);
    expect(far.to - far.from).toBe(1200);
  });
});
