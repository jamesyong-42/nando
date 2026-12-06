/**
 * What a title drawn from its distance field can do that HTML lettering cannot:
 * - `swell`: it arrives as hairlines that fatten into letters, one after another, and
 *   leaves the same way;
 * - `flood`: it arrives as outlines, and the colour floods in from the pointer;
 * - `hollow`: around the pointer the letters open into outlines, so what is behind shows;
 * - `thin`: around the pointer the letters wear down to a lighter weight;
 * - `drag`: the letters near the pointer are pulled along with it and spring back.
 */
export const TITLE_EFFECTS = ['swell', 'flood', 'hollow', 'thin', 'drag'] as const;
export type TitleEffect = (typeof TITLE_EFFECTS)[number];

/** The effects used when the address does not choose. */
export const DEFAULT_TITLE_EFFECTS: readonly TitleEffect[] = ['swell', 'hollow', 'drag'];

/**
 * The effects to use, given `location.search`. `?title=` names them, separated by
 * commas (`?title=flood,thin`); `?title=none` leaves a plain fade.
 */
export function titleEffects(search: string): ReadonlySet<TitleEffect> {
  const choice = new URLSearchParams(search).get('title');
  if (choice === null) return new Set(DEFAULT_TITLE_EFFECTS);
  const names = choice.split(',').map((name) => name.trim().toLowerCase());
  return new Set(TITLE_EFFECTS.filter((effect) => names.includes(effect)));
}
