/**
 * The loupe: what lies under the pointer is drawn larger, and what lies around it moves
 * outwards and shrinks a little, so that nothing overlaps: the room the middle takes is
 * given up, a little each, by everything out to the loupe's edge. The shader does these
 * sums for every letter (material.ts); here they move the words that stay HTML.
 */

/** How much larger the loupe draws what is at its middle (0.3 is 30% larger). */
export const MAGNIFY = 0.3;

/**
 * How many times further from the loupe's middle something is drawn that lies
 * `distance` from it, when the loupe reaches `reach` and is `strength` (0…1) of the way in.
 */
export function spread(distance: number, reach: number, strength: number): number {
  const along = reach > 0 ? Math.min(1, distance / reach) : 1;
  return 1 + MAGNIFY * strength * (1 - along) ** 3;
}

/**
 * How many times larger it is drawn there: the rate at which `spread` moves things
 * apart. Above 1 in the middle quarter of the loupe, a little below 1 outside it.
 */
export function magnification(distance: number, reach: number, strength: number): number {
  const along = reach > 0 ? Math.min(1, distance / reach) : 1;
  return 1 + MAGNIFY * strength * (1 - along) ** 2 * (1 - 4 * along);
}
