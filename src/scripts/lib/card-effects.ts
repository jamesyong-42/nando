/**
 * What the featured cards do under the pointer:
 * - `tilt`: the frame leans away in 3D and catches the light (scripts/card-tilt.ts);
 * - `drag`: the picture is pulled along with the pointer and springs back;
 * - `ripple`: moving over the picture sends rings across it, like water;
 * - `strum`: the picture is cut into strings that the pointer plucks as it crosses.
 * The last three are drawn by the `media-cards` WebGL scene, so they need WebGL; the
 * tilt does not.
 */
export const CARD_EFFECTS = ['tilt', 'drag', 'ripple', 'strum'] as const;
export type CardEffect = (typeof CARD_EFFECTS)[number];

/** The effects used when the address does not choose. */
export const DEFAULT_CARD_EFFECTS: readonly CardEffect[] = ['tilt', 'drag'];

/**
 * The effects to use, given `location.search`. `?hover=` names them, separated by
 * commas (`?hover=tilt,ripple`); `?hover=none` turns them all off.
 */
export function cardEffects(search: string): ReadonlySet<CardEffect> {
  const choice = new URLSearchParams(search).get('hover');
  if (choice === null) return new Set(DEFAULT_CARD_EFFECTS);
  const names = choice.split(',').map((name) => name.trim().toLowerCase());
  return new Set(CARD_EFFECTS.filter((effect) => names.includes(effect)));
}
