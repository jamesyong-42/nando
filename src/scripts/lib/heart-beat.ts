import type { Place } from './heart-gesture';

/**
 * What a drawn heart sets off (src/scripts/heart.ts), as one motion: the line is caught
 * and drawn clean, beats twice, answers in words on the second beat, and goes to the
 * pointer to be kept. The clock is in seconds from the catch.
 */
export const BEAT = {
  /** The two beats. */
  lub: 0.1,
  dub: 0.4,
  /** The heart sets off for the pointer. */
  goes: 0.66,
  /** It is given up for arrived this long after setting off, wherever it is. */
  arrives: 0.8,
  /** The words: from one letter to the next, how long they stand, how long a letter
   *  takes to go (heart.css: keep the two in step). */
  each: 0.04,
  stands: 1.5,
  leaves: 0.4,
} as const;

/** How hard each beat kicks the heart's size, per second: the second is the stronger. */
export const KICK = { lub: 2.4, dub: 3.4 } as const;
/** How far the drawn line is taken towards the heart it is most like: 1 would be all the way. */
export const TIGHT = 0.4;
/** How wide the heart is kept on the cursor, in pixels. */
export const KEPT_SIZE = 15;

/** An echo of the heart, sent out by a beat: how long it travels, how it starts and ends. */
export const ECHO = { takes: 1, alpha: 0.9, width: 3, thin: 1 } as const;

/**
 * An echo `age` seconds after its beat: how large against the heart, how clear and how
 * thick. It leaves fast and slows, and is gone when it has grown to `reach`.
 */
export function echo(
  age: number,
  reach: number,
): { scale: number; alpha: number; width: number } | undefined {
  if (age < 0 || age >= ECHO.takes) return undefined;
  const way = age / ECHO.takes;
  const out = 1 - (1 - way) ** 2;
  return {
    scale: 1 + (reach - 1) * out,
    alpha: ECHO.alpha * (1 - way) ** 1.5,
    width: ECHO.width + (ECHO.thin - ECHO.width) * way,
  };
}

/**
 * The second beat floods the window with ink, from the heart and in its shape, for the
 * words to stand in: over the page they would be lost among its own text. How clear the
 * ink is, how long it takes to show at all, to cover the window and to go again, and how
 * long after the words have begun to leave it follows them.
 */
export const FLOOD = { alpha: 0.92, shows: 0.1, rises: 0.5, lingers: 0.15, drains: 0.6 } as const;

/**
 * The flood `since` seconds after the second beat: how large against the heart, and how
 * clear. At 1 it is the heart itself, at `cover` it hides the window, at `least` it is
 * the heart kept on the cursor. It grows by the same share each moment, so that it is
 * seen as a heart before it is too large to be seen whole, and goes back the same way.
 */
export function flood(
  since: number,
  cover: number,
  least: number,
): { scale: number; alpha: number } | undefined {
  const leaves = BEAT.stands + FLOOD.lingers;
  if (since < 0 || since >= leaves + FLOOD.drains) return undefined;
  const alpha = FLOOD.alpha * Math.min(1, since / FLOOD.shows);
  if (since < leaves) return { scale: cover ** Math.min(1, since / FLOOD.rises), alpha };
  return { scale: cover * (least / cover) ** ((since - leaves) / FLOOD.drains), alpha };
}

/** The drawn outline taken `by` of the way to the heart it is most like, point for point. */
export function tightened(outline: readonly Place[], ideal: readonly Place[], by: number): Place[] {
  return outline.map((point, index) => {
    const to = ideal[index] ?? point;
    return { x: point.x + (to.x - point.x) * by, y: point.y + (to.y - point.y) * by };
  });
}

/**
 * An outline as an SVG path that fills a box of 100 by 100 from its middle, in whole
 * numbers: short enough to keep for the visit.
 */
export function keepsake(points: readonly Place[], count = 32): string {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  const size = Math.max(width, height) || 1;
  const every = Math.max(1, Math.floor(points.length / count));
  return (
    points
      .filter((_, index) => index % every === 0)
      .map((point, index) => {
        const x = Math.round(50 + ((point.x - left - width / 2) / size) * 100);
        const y = Math.round(50 + ((point.y - top - height / 2) / size) * 100);
        return `${index === 0 ? 'M' : 'L'}${x} ${y}`;
      })
      .join('') + 'Z'
  );
}

/** Whether a kept string is such a path and nothing else: it is put into the page. */
export function isKeepsake(kept: string | null): kept is string {
  return kept !== null && /^M\d{1,3} \d{1,3}(L\d{1,3} \d{1,3}){8,80}Z$/.test(kept);
}

/**
 * The cursor wears the heart for this long (ms), beating now and then; then the heart
 * goes back into the dot, which takes `goes` (cursor.css: keep the two in step).
 */
export const WORN = { lasts: 20_000, goes: 450 } as const;

/** What is kept of a worn heart from page to page: its outline, and until when it is worn. */
export function worn(outline: string, until: number): string {
  return `${Math.round(until)}|${outline}`;
}

/**
 * Reads what `worn` wrote, at the time `now` (both in ms, on the same clock): the
 * outline, and how long it is still to be worn. Undefined if nothing sound is kept, or
 * its time is up.
 */
export function stillWorn(
  kept: string | null,
  now: number,
): { outline: string; left: number } | undefined {
  const [until = '', outline = '', ...more] = (kept ?? '').split('|');
  const left = /^\d{1,16}$/.test(until) ? Number(until) - now : 0;
  if (more.length > 0 || !isKeepsake(outline) || left <= 0 || left > WORN.lasts) return undefined;
  return { outline, left };
}
