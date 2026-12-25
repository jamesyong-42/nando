/**
 * The handwritten words of the wash between pages (src/lib/wash-lead.ts), baked as a font
 * of one character (scripts/hand-atlas.ts): so they are placed and drawn as lettering is.
 * Pure, so it can be tested without a browser.
 */
import { HAND_CHARACTER } from '../../../lib/wash-lead';
import { glyphOf, type FontData } from './font';
import type { Placement } from './layout';

/** How wide the words' own picture is, in their ems: the baked box has room around it. */
export function handWidth(font: FontData): number | undefined {
  const glyph = glyphOf(font, HAND_CHARACTER);
  // The room is the same on every side, and the character's origin is the picture's corner.
  return glyph && glyph.right + glyph.left;
}

/**
 * The words as one character, where the page lays their picture out.
 *
 * @param box The picture's box, in CSS pixels: its left, its top and its width.
 */
export function handPlacement(
  font: FontData,
  box: { left: number; top: number; width: number },
): Placement | undefined {
  const wide = handWidth(font);
  if (!wide || box.width <= 0) return undefined;
  return { code: HAND_CHARACTER, x: box.left, baseline: box.top, size: box.width / wide };
}
