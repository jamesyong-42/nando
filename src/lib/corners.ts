import type { z } from 'astro/zod';
import type { panel, Rectangle } from './schema';

type Panel = z.infer<typeof panel>;

/**
 * A picture's corners where its panel says nothing, in canvas units: what the original
 * gives its pictures, on its desktop and its phone layouts alike.
 */
export const PICTURE_RADIUS = 2;

/** The canvases' widths, in their own units (see layout.ts). */
const DESKTOP = 1024;
const PHONE = 320;

/** As wide as its canvas, to within what the eye takes for its edge. */
function spans([left, , width]: Rectangle, canvas: number) {
  const slack = canvas / 256;
  return left <= slack && left + width >= canvas - slack;
}

/**
 * How far a panel's corners are rounded on each canvas, in that canvas's units.
 * - A picture is rounded by `PICTURE_RADIUS` unless its panel says otherwise (`radius`);
 *   anything else only if its panel says so.
 * - Nothing that is as wide as its canvas is rounded: its corners are the window's.
 * - A drawing or a cut-out has no corners to round.
 *
 * @param drawn The picture is an SVG or has see-through parts (`cutout` in src/data/images.json).
 */
export function corners(item: Panel, drawn = false): { desktop: number; phone: number } {
  if (item.type === 'copy') return { desktop: 0, phone: 0 };
  const radius = item.radius ?? (item.type === 'image' && !drawn ? PICTURE_RADIUS : 0);
  return {
    desktop: spans(item.frame, DESKTOP) ? 0 : radius,
    // Without a place on a phone canvas a panel is a row of the column, as wide as it.
    phone: !item.phoneFrame || spans(item.phoneFrame, PHONE) ? 0 : radius,
  };
}
