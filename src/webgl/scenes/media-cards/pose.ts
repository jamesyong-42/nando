import type { Tilt } from '../../../scripts/lib/tilt';

/** How a card's media sits in its frame: scaled about the centre, then shifted. */
export interface Pose {
  /** In frame widths and heights. */
  shiftX: number;
  shiftY: number;
  scale: number;
}

/**
 * The page moves a card's media twice (gallery.css): the inner parallax shifts and
 * scales it, and inside that the tilt shifts and grows it. This is the two as one.
 */
export function mediaPose(inner: { shift: number; scale: number }, tilt: Tilt): Pose {
  return {
    shiftX: inner.scale * tilt.shiftX,
    shiftY: inner.shift + inner.scale * tilt.shiftY,
    scale: inner.scale * tilt.zoom,
  };
}
