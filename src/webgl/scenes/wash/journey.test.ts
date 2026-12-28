import { describe, expect, it } from 'vitest';
import {
  amble,
  carriedBy,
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
  dropLeft,
  headingPlace,
  titleDrop,
  takenBack,
  ridesBelow,
  writtenBy,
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

describe('titleDrop', () => {
  it('takes a heading half-way down the window, by whole pixels', () => {
    // Two lines, 342 high, whose place is 86 from the top of a window 900 deep.
    expect(titleDrop(900, 86, 428)).toBe(193);
    expect(titleDrop(901, 86.3, 428.3)).toBe(193);
  });

  it('leaves a heading that is already that far down where it is', () => {
    expect(titleDrop(400, 86, 428)).toBe(0);
    expect(titleDrop(664, 94, 706)).toBe(0);
  });
});

describe('dropLeft', () => {
  it('goes from all of the drop to none of it, in whole device pixels', () => {
    expect(dropLeft(193, 1)).toBe(193);
    expect(dropLeft(193, 0)).toBe(0);
    expect(dropLeft(193, 0.5)).toBe(97);
    expect(dropLeft(193, 0.5, 2)).toBe(96.5);
    expect(dropLeft(193, 1.2)).toBe(193);
  });
});

describe('headingPlace', () => {
  it('is where the heading is in the window', () => {
    expect(headingPlace({ left: 20, top: 94, width: 280, height: 272 })).toEqual({
      left: 20,
      right: 300,
      top: 94,
      foot: 366,
    });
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

describe('the words before the heading', () => {
  it('are written as the edge comes by, there and back', () => {
    expect(writtenBy(100, 200, 500)).toBe(0);
    expect(writtenBy(350, 200, 500)).toBeCloseTo(0.5);
    expect(writtenBy(500, 200, 500)).toBe(1);
    // In a window that has no room for them to set in, they are there at once.
    expect(writtenBy(200, 200, 150)).toBe(0);
    expect(writtenBy(201, 200, 150)).toBe(1);
  });

  it('comes up the window behind the edge, and is set down softly in its place', () => {
    const [height, top] = [900, 420];
    let last = Infinity;
    for (let travel = 0; travel <= 1000; travel++) {
      const below = ridesBelow(travel, height, top);
      // Never above its place, never back, and in the ink: below the plain edge.
      expect(below).toBeGreaterThanOrEqual(0);
      expect(below).toBeLessThanOrEqual(last);
      expect(top + below).toBeGreaterThan(height - travel);
      // It goes no faster than the edge.
      if (last !== Infinity) expect(last - below).toBeLessThanOrEqual(1 + 1e-9);
      last = below;
    }
    expect(last).toBe(0);
    // It starts below the window's foot, where nobody sees it.
    expect(top + ridesBelow(0, height, top)).toBeGreaterThan(height);
  });

  const way = carryWay(570, 86, 193, 60, 170);

  it('are whole until the edge takes the heading up, and gone before it is home', () => {
    expect(takenBack(way.from - 50, way)).toBe(0);
    expect(takenBack(way.from, way)).toBe(0);
    const gone = Array.from({ length: 1000 }, (_, i) => way.from + i).find(
      (travel) => takenBack(travel, way) === 1,
    );
    expect(gone).toBeLessThan(way.to);
    // Not long before: they go while the blue heading comes to the yellow one.
    expect(carriedBy(gone ?? 0, way)).toBeGreaterThan(0.95);
    expect(carriedBy(gone ?? 0, way)).toBeLessThan(1);
  });

  it('are half gone where the edge stands half-way, and stay so', () => {
    const half = way.from + (way.to - way.from) * 0.425;
    expect(takenBack(half, way)).toBeCloseTo(0.5);
  });

  it('are taken back over a heading that has no way to go', () => {
    const still = carryWay(150, 750, 0, 60, 170);
    expect(takenBack(still.from, still)).toBe(0);
    expect(takenBack(still.to, still)).toBe(1);
  });
});
