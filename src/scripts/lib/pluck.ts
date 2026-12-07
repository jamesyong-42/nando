/**
 * A string of the opening spread, plucked (src/webgl/scenes/intro-strings). The scene
 * says so with an event on the document, and the sound (src/scripts/sound.ts) plays the
 * note if the visitor has turned it on. Neither knows the other.
 */
export const PLUCK_EVENT = 'strings:pluck';

export interface Pluck {
  /** Which string, counted from the top of the page, and how many there are. */
  string: number;
  strings: number;
  /** Where along it, 0 (left) … 1. */
  along: number;
  /** How hard, 0…1. */
  strength: number;
}

/** Announces a pluck. */
export function announcePluck(pluck: Pluck) {
  document.dispatchEvent(new CustomEvent<Pluck>(PLUCK_EVENT, { detail: pluck }));
}

/** The pluck an event carries, if it is one of these. */
export function pluckOf(event: Event): Pluck | undefined {
  if (!(event instanceof CustomEvent)) return undefined;
  const detail: unknown = event.detail;
  if (typeof detail !== 'object' || detail === null) return undefined;
  const { string, strings, along, strength } = detail as Record<string, unknown>;
  return typeof string === 'number' &&
    typeof strings === 'number' &&
    typeof along === 'number' &&
    typeof strength === 'number'
    ? { string, strings, along, strength }
    : undefined;
}

/**
 * The note a string sounds, as a place in a scale of `notes` notes that rises with its
 * index: the top string the highest, the others down the scale in thirds, as far as it goes.
 */
export function pluckNote(string: number, strings: number, notes: number): number {
  const top = notes - 1;
  const step = strings > 1 ? Math.min(2, top / (strings - 1)) : 0;
  return Math.max(0, Math.min(top, Math.round(top - string * step)));
}

/**
 * How hard the strings are pushed when the page's scroll changes speed: they lag behind
 * a page that starts to move, and swing on when it stops. Pure, so it can be tested.
 *
 * @param before The scroll's speed before, in CSS pixels per second (down is positive).
 * @param after Its speed now.
 * @returns Speed to add to the strings, in CSS pixels per second, down the page.
 */
export function scrollPush(before: number, after: number, gain: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, (after - before) * gain));
}
