/**
 * The looks the wash between two pages can take. `?wash=` picks one, so they can be
 * compared in the browser; the scene carries the choice on to the next page.
 */
export const WASH_LOOKS = [
  /** Ink soaking up through paper: a feathered front, a pale wet margin ahead of it, dark lines where it dries. */
  'ink',
  /** The same ink, let fall below the window: it spreads from under the pointer. */
  'blot',
  /** A body of liquid with a rolling surface, thin films running ahead and drops thrown up. */
  'tide',
  /** Round-ended bands that climb at their own pace, like the intro's strings stood on end. */
  'ribbons',
  /** A dome that swells from below the window until it fills it. */
  'bloom',
] as const;
export type WashLook = (typeof WASH_LOOKS)[number];

export const DEFAULT_WASH_LOOK: WashLook = 'ink';

/**
 * What the letters of the heading do in the wash (liquid.ts). `?letters=` picks one, and
 * is carried on like the wash's look.
 */
export const LETTER_LOOKS = [
  /** Ink stirred into ink, as in marbled paper: swirls that come unstirred into type. */
  'stir',
  /** They well up: beads that swell, run together and draw tight into type. */
  'well',
  /** They lie under the surface, which rolls as the front goes by. */
  'ripple',
  /** A hairline at the front that thickens into the letter. */
  'plain',
] as const;
export type LetterLook = (typeof LETTER_LOOKS)[number];

export const DEFAULT_LETTER_LOOK: LetterLook = 'ripple';

/** The letters an address asks for (`?letters=stir`); any other name is the default. */
export function letterLook(search: string): LetterLook {
  const choice = new URLSearchParams(search).get('letters');
  return LETTER_LOOKS.find((look) => look === choice) ?? DEFAULT_LETTER_LOOK;
}

/** Looks painted as ink in paper; the others are a flat sheet of colour with a lit rim. */
export const soaks = (look: WashLook) => look === 'ink' || look === 'blot';
/** Looks that spread from a point below the window; the others rise level from its bottom. */
export const spreads = (look: WashLook) => look === 'blot' || look === 'bloom';

const isLook = (name: string): name is WashLook => WASH_LOOKS.some((look) => look === name);

/**
 * The look an address asks for: `?wash=ribbons`. Without the parameter the default;
 * `?wash=none` (or a name that is not a look) turns the wash off, and pages change as
 * they do without WebGL.
 */
export function washLook(search: string): WashLook | undefined {
  const choice = new URLSearchParams(search).get('wash');
  if (choice === null) return DEFAULT_WASH_LOOK;
  return isLook(choice) ? choice : undefined;
}

/**
 * The parameters of `search` that the next page needs to look the same: the looks, and
 * the WebGL switch (`?webgl=2`). As a query string, or '' if there are none.
 */
export function carriedSearch(search: string): string {
  const from = new URLSearchParams(search);
  const carried = new URLSearchParams();
  for (const name of ['wash', 'letters', 'webgl']) {
    const value = from.get(name);
    if (value !== null) carried.set(name, value);
  }
  const query = carried.toString();
  return query ? `?${query}` : '';
}
