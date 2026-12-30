import type { z } from 'astro/zod';
import { turned } from './panel-effects';
import type { panel } from './schema';

type Panel = z.infer<typeof panel>;

/**
 * How a case-study panel answers the scroll and the pointer, as the featured cards on
 * the home page do (src/webgl/scenes/media-cards, src/scripts/card-tilt.ts):
 * - `framed`: a picture or loop that stands on the page with paper around it. It flexes
 *   with the scroll, is pulled about by the pointer and leans under it.
 * - `bleed`: one that runs off the sides of the page. It flexes and is pulled about, but
 *   does not lean: its sides would come away from the window's.
 */
export type CardKind = 'framed' | 'bleed';

/** The width of the desktop canvas, in its own units (see layout.ts). */
const CANVAS = 1024;

/**
 * Whether a panel is such a card, and of which kind. Only whole, opaque pictures are:
 * stills and silent loops. A film, a slideshow or a sequence has controls of its own; a
 * drawing (SVG), an animation (GIF) or a cut-out is not a rectangle of picture that a
 * canvas could redraw.
 *
 * @param cutout The picture has see-through parts (`cutout` in src/data/images.json).
 */
export function panelCard(panel: Panel, cutout = false): CardKind | undefined {
  // The effects are for a mouse, and phones never show a phone-only panel to one.
  if (panel.phoneOnly) return undefined;
  // A canvas redraws a picture in its upright box (see `turned`, panel-effects.ts).
  if (turned(panel)) return undefined;
  if (panel.type === 'clip') {
    // A clip with sound has a player's controls on it (src/scripts/player.ts), and one
    // that waits to be started shows its poster.
    if (!panel.autoplay || !panel.muted) return undefined;
  } else if (panel.type === 'image') {
    if (cutout || /\.(svg|gif)$/i.test(panel.src)) return undefined;
  } else {
    return undefined;
  }
  const [left, , width] = panel.frame;
  return left < 0 || left + width > CANVAS ? 'bleed' : 'framed';
}
