/**
 * What running text drawn from its distance field can do that HTML text cannot.
 *
 * How it arrives when it scrolls into view, line after line (one of):
 * - `focus`: it comes into focus, from a soft blur to sharp letters;
 * - `rise`: each letter rises into its line from behind the line's lower edge;
 * - `swell`: it grows from hairlines into letters, as the titles do.
 *
 * What it does around the pointer (any of):
 * - `bold`: the letters put on weight;
 * - `loupe`: the letters grow, and their neighbours move aside to make room;
 * - `tint`: the letters take the page's other colour.
 */
export const TEXT_ARRIVALS = ['focus', 'rise', 'swell'] as const;
export const TEXT_TOUCHES = ['bold', 'loupe', 'tint'] as const;
export type TextArrival = (typeof TEXT_ARRIVALS)[number];
export type TextTouch = (typeof TEXT_TOUCHES)[number];

export interface TextEffects {
  /** How text arrives; undefined if it is simply there, as in HTML. */
  arrival: TextArrival | undefined;
  touches: ReadonlySet<TextTouch>;
}

/** The effects used when the address does not choose. */
export const DEFAULT_TEXT_EFFECTS = ['focus', 'bold', 'loupe'] as const;

/**
 * The effects to use, given `location.search`. `?text=` names them, separated by commas
 * (`?text=rise,tint`); the first arrival named counts, and `?text=none` leaves the
 * text as HTML sets it.
 */
export function textEffects(search: string): TextEffects {
  const choice = new URLSearchParams(search).get('text');
  const names: readonly string[] =
    choice === null
      ? DEFAULT_TEXT_EFFECTS
      : choice.split(',').map((name) => name.trim().toLowerCase());
  return {
    arrival: TEXT_ARRIVALS.find((effect) => effect === names.find(isArrival)),
    touches: new Set(TEXT_TOUCHES.filter((effect) => names.includes(effect))),
  };
}

function isArrival(name: string): name is TextArrival {
  return TEXT_ARRIVALS.some((effect) => effect === name);
}
