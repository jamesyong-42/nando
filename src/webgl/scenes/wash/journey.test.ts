import { describe, expect, it } from 'vitest';
import {
  amble,
  Departure,
  edgeTravel,
  filmSpread,
  glide,
  PLAIN_LEADS,
  reachedAt,
  rise,
  riseWithin,
  runwayProgress,
  spill,
  spillTime,
  titleDrop,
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
    expect(spill(0.1)).toBeGreaterThan(0.12);
    expect(spill(1) - spill(0.9)).toBeLessThan(spill(0.1) - spill(0));
  });

  it('takes longer the further there is to go, and never no time at all', () => {
    expect(spillTime(2800)).toBeCloseTo(2);
    expect(spillTime(1400)).toBeCloseTo(1);
    expect(spillTime(10)).toBeGreaterThan(0.4);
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
  it('opens the next page once the visitor has scrolled to the end and the wash covers', () => {
    const departure = new Departure();
    expect(departure.update(0, false)).toBe('wait');
    expect(departure.update(0.7, false)).toBe('wait');
    expect(departure.update(1, false)).toBe('wait');
    expect(departure.update(1, true)).toBe('go');
    expect(departure.update(1, true)).toBe('wait');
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
  it('puts the middle of the heading half-way down the window', () => {
    // A heading from 86 to 260 has its middle at 173; half a 900-pixel window is 450.
    expect(titleDrop(900, 86, 174)).toBe(277);
  });

  it('is a whole number of pixels, so the lettering stays sharp', () => {
    expect(Number.isInteger(titleDrop(813, 86.4, 173.7))).toBe(true);
  });

  it('never carries a heading above its own place', () => {
    expect(titleDrop(600, 86, 520)).toBe(0);
  });
});

describe('reachedAt', () => {
  const leads = { in: 100, out: 200 };

  it('is the reverse of edgeTravel at either pace', () => {
    for (const pace of [glide, amble]) {
      for (const time of [0.1, 0.35, 0.5, 0.8]) {
        const travel = edgeTravel(pace(time), 900, leads);
        expect(reachedAt(travel, 900, leads, pace)).toBeCloseTo(time, 4);
      }
    }
  });

  it('is 0 for a place the edge starts beyond, and 1 for one it never gets to', () => {
    expect(reachedAt(-150, 900, leads, amble)).toBe(0);
    expect(reachedAt(1200, 900, leads, amble)).toBe(1);
  });
});

describe('the heading rising', () => {
  it('is in its place before the edge gets there', () => {
    const within = riseWithin(0.38);
    expect(within).toBe(0.38);
    expect(rise(0, within)).toBe(0);
    expect(rise(0.38, within)).toBe(1);
    expect(rise(0.9, within)).toBe(1);
  });

  it('takes no longer than half the leaving, however late the edge arrives', () => {
    expect(riseWithin(0.9)).toBe(0.5);
    expect(rise(0.5, riseWithin(0.9))).toBe(1);
  });

  it('is not rushed where the edge arrives almost at once', () => {
    expect(riseWithin(0.02)).toBe(0.2);
  });

  it('starts and ends slowly', () => {
    const within = 0.5;
    expect(rise(0.05, within)).toBeLessThan(0.05);
    expect(rise(0.25, within)).toBeCloseTo(0.5);
    expect(rise(0.45, within)).toBeGreaterThan(0.95);
  });
});
