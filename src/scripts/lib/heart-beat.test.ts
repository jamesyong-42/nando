import { describe, expect, it } from 'vitest';
import {
  BEAT,
  ECHO,
  echo,
  FLOOD,
  flood,
  isKeepsake,
  keepsake,
  stillWorn,
  tightened,
  worn,
  WORN,
} from './heart-beat';

const square = [
  { x: 10, y: 20 },
  { x: 50, y: 20 },
  { x: 50, y: 40 },
  { x: 10, y: 40 },
];

describe('echo', () => {
  it('starts on the heart and ends at its reach, gone', () => {
    expect(echo(0, 8)).toEqual({ scale: 1, alpha: ECHO.alpha, width: ECHO.width });
    expect(echo(ECHO.takes, 8)).toBeUndefined();
    expect(echo(-0.1, 8)).toBeUndefined();
  });

  it('leaves fast and slows, fading and thinning all the way', () => {
    const early = echo(ECHO.takes * 0.25, 9);
    const late = echo(ECHO.takes * 0.75, 9);
    expect(early && late).toBeDefined();
    if (!early || !late) return;
    expect(early.scale - 1).toBeGreaterThan(9 - late.scale);
    expect(late.scale).toBeLessThan(9);
    expect(late.alpha).toBeLessThan(early.alpha);
    expect(late.width).toBeLessThan(early.width);
  });
});

describe('flood', () => {
  const cover = 40;
  const least = 0.05;
  const leaves = BEAT.stands + FLOOD.lingers;

  it('starts as the heart itself, and is seen as a heart for a while', () => {
    expect(flood(-0.01, cover, least)).toBeUndefined();
    expect(flood(0, cover, least)).toEqual({ scale: 1, alpha: 0 });
    // A third of the way through its rise it is still under four hearts across.
    expect(flood(FLOOD.rises / 3, cover, least)?.scale).toBeLessThan(4);
  });

  it('covers the window for as long as the words stand', () => {
    for (const since of [FLOOD.rises, 1, BEAT.stands, leaves - 0.001]) {
      expect(flood(since, cover, least)?.scale).toBeCloseTo(cover, 6);
      expect(flood(since, cover, least)?.alpha).toBe(FLOOD.alpha);
    }
  });

  it('goes back into the heart on the cursor, and is over before the words are', () => {
    const half = flood(leaves + FLOOD.drains / 2, cover, least)?.scale ?? 0;
    expect(half).toBeCloseTo(Math.sqrt(cover * least), 6);
    expect(flood(leaves + FLOOD.drains - 0.001, cover, least)?.scale).toBeCloseTo(least, 1);
    expect(flood(leaves + FLOOD.drains, cover, least)).toBeUndefined();
    // The last of ten letters has gone this long after the second beat.
    expect(leaves + FLOOD.drains).toBeLessThanOrEqual(BEAT.stands + 9 * BEAT.each + BEAT.leaves);
  });
});

describe('tightened', () => {
  it('takes each point part of the way to its counterpart', () => {
    const ideal = square.map((point) => ({ x: point.x + 10, y: point.y - 20 }));
    expect(tightened(square, ideal, 0)).toEqual(square);
    expect(tightened(square, ideal, 1)).toEqual(ideal);
    expect(tightened(square, ideal, 0.5)[0]).toEqual({ x: 15, y: 10 });
  });
});

describe('keepsake', () => {
  it('fits the outline in a box of 100 from its middle, keeping its proportion', () => {
    expect(keepsake(square)).toBe('M0 25L100 25L100 75L0 75Z');
  });

  it('keeps no more points than asked', () => {
    const ring = Array.from({ length: 128 }, (_, index) => ({
      x: Math.cos((index * Math.PI) / 64),
      y: Math.sin((index * Math.PI) / 64),
    }));
    expect(keepsake(ring).match(/[ML]/g)).toHaveLength(32);
    expect(isKeepsake(keepsake(ring))).toBe(true);
  });

  it('is told from anything else that may be found in storage', () => {
    expect(isKeepsake(null)).toBe(false);
    expect(isKeepsake('')).toBe(false);
    expect(isKeepsake('M0 0L1 1Z')).toBe(false);
    expect(isKeepsake(`${keepsake(square)}"><script>`)).toBe(false);
  });
});

describe('the heart the cursor wears', () => {
  const outline = 'M50 20L60 10L75 8L88 15L95 30L92 48L80 65L65 80L50 92L35 80L20 65Z';

  it('is worn for a while, and the time goes on from page to page', () => {
    const kept = worn(outline, 1_000_000 + WORN.lasts);
    expect(stillWorn(kept, 1_000_000)).toEqual({ outline, left: WORN.lasts });
    expect(stillWorn(kept, 1_000_000 + WORN.lasts - 300)).toEqual({ outline, left: 300 });
  });

  it('is the dot again once its time is up', () => {
    const kept = worn(outline, 5000);
    expect(stillWorn(kept, 5000)).toBeUndefined();
    expect(stillWorn(kept, 90_000)).toBeUndefined();
  });

  it('takes nothing that it did not write', () => {
    expect(stillWorn(null, 0)).toBeUndefined();
    expect(stillWorn(outline, 0)).toBeUndefined();
    expect(stillWorn(`soon|${outline}`, 0)).toBeUndefined();
    expect(stillWorn(`5000|${outline}"><script>`, 0)).toBeUndefined();
    expect(stillWorn(`5000|${outline}|more`, 0)).toBeUndefined();
    // Nor a time further off than a heart is ever worn: the clock was set back.
    expect(stillWorn(worn(outline, 10 * WORN.lasts), 0)).toBeUndefined();
  });
});
