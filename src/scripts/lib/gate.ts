/**
 * The gate of the opening page (src/scripts/gate.ts): the page shows only its signature
 * and a bar along the top of the window until what its first windows need has arrived,
 * then opens in one motion. The root's `data-gate` says how far that has got:
 *
 *   loading → falling (the full bar drops to the first rule, the signature leaves the
 *   middle) → open (the rest of the spread arrives; the page scrolls) → no attribute.
 */
export const GATE = {
  /** The bar crosses the whole window in no less than this (seconds). */
  fills: 0.5,
  /**
   * While something is still on its way the bar creeps on, towards this share of what
   * is left, at this pace (seconds to get most of the way): it never stands still.
   */
  ahead: 0.3,
  creeps: 4,
  /** The full bar takes this long to drop to the first rule… */
  falls: 0.4,
  /** …and to give way to it, as the rest of the spread comes up. */
  fades: 0.3,
  /** The signature's way from the middle of the window to its place. */
  travels: 0.9,
  /** A page still waiting after this long opens with what it has. */
  longest: 12,
  /** Pictures this many windows down the page are waited for; what lies below is not. */
  near: 2,
} as const;

/** Sent on the document when the gate opens: what was held may arrive. */
export const GATE_OPENS = 'gate:opens';

/** Whether a gate still holds the page back. */
export function gateHolds(state: string | undefined): boolean {
  return state === 'loading' || state === 'falling';
}

/**
 * How much of the bar shows `seconds` later (0…1), given how much has `arrived` (0…1).
 * It runs up to what has arrived at an even pace, creeps on beyond that while it waits,
 * never goes back, and is full only once everything is there.
 */
export function advance(shown: number, arrived: number, seconds: number): number {
  const there = Math.min(1, Math.max(0, arrived));
  if (shown < there) return Math.min(there, shown + seconds / GATE.fills);
  if (there >= 1) return 1;
  const reach = there + GATE.ahead * (1 - there);
  if (shown >= reach) return shown;
  return shown + (reach - shown) * (1 - Math.exp(-seconds / GATE.creeps));
}
