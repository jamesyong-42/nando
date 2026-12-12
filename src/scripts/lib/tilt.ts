/**
 * Pointer tilt for gallery cards: the frame leans away under the pointer, as if pressed
 * there, and the media, which sits a little behind the frame, shifts against the lean.
 */

/** The lean with the pointer at an edge of the card, in degrees. */
export const TILT_ANGLE = 5;
/** How far away the viewer is, in card sizes (the longer side). Closer is more dramatic. */
export const TILT_DISTANCE = 2.5;
/** How far the media shifts against a full lean, as a fraction of its frame. */
export const TILT_DEPTH = 0.012;
/** How much the media grows while the pointer is on the card. It makes room for the shift. */
export const TILT_ZOOM = 0.04;

/** Where the pointer is on a card: −1…1 from left to right and from top to bottom. */
export interface Lean {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/** Whether a point (viewport coordinates) is on a box. */
export function isOver(x: number, y: number, box: Box): boolean {
  return x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height;
}

/** The lean a pointer at `x`, `y` (viewport coordinates) asks of the card in `box`. */
export function leanAt(x: number, y: number, box: Box): Lean {
  if (box.width <= 0 || box.height <= 0) return { x: 0, y: 0 };
  return {
    x: clamp(((x - box.left) / box.width) * 2 - 1, 1),
    y: clamp(((y - box.top) / box.height) * 2 - 1, 1),
  };
}

/**
 * The custom properties read by gallery.css.
 * @param hover How far the card has responded to the pointer being on it, 0…1.
 * @param size The card's longer side in CSS pixels.
 * @param strength How far it leans, as a share of `TILT_ANGLE` (`tilt` in
 *   src/lib/effects.ts).
 */
export function tiltStyle(lean: Lean, hover: number, size: number, strength = 1) {
  const zoom = 1 + Math.max(0, hover) * TILT_ZOOM;
  // The media may shift only as far as its growth covers, or its edge would show.
  const room = (zoom - 1) / 2;
  const shift = (amount: number) => (clamp(-amount * TILT_DEPTH, room) * 100).toFixed(3);
  return {
    // The edge under the pointer moves away from the viewer.
    '--tilt-rx': `${(-lean.y * TILT_ANGLE * strength).toFixed(3)}deg`,
    '--tilt-ry': `${(lean.x * TILT_ANGLE * strength).toFixed(3)}deg`,
    '--tilt-distance': `${Math.max(1, Math.round(size * TILT_DISTANCE)).toFixed(0)}px`,
    '--tilt-shift-x': `${shift(lean.x)}%`,
    '--tilt-shift-y': `${shift(lean.y)}%`,
    '--tilt-zoom': zoom.toFixed(4),
  };
}

/** The properties `tiltStyle` sets, for clearing them again. */
export const TILT_PROPERTIES = [
  '--tilt-rx',
  '--tilt-ry',
  '--tilt-distance',
  '--tilt-shift-x',
  '--tilt-shift-y',
  '--tilt-zoom',
] as const;

/** A card's tilt as the page shows it. */
export interface Tilt {
  /** The lean, −1…1 each way (see Lean). */
  leanX: number;
  leanY: number;
  /** How far the media is shifted, in frame widths and heights. */
  shiftX: number;
  shiftY: number;
  /** How much the media has grown. */
  zoom: number;
}

/** Reads the tilt back from a card. Without the effect that is no lean, no shift, zoom 1. */
export function readTilt(card: HTMLElement): Tilt {
  const number = (property: string, fallback: number) => {
    const value = Number.parseFloat(card.style.getPropertyValue(property));
    return Number.isFinite(value) ? value : fallback;
  };
  return {
    // `+ 0` turns −0 into 0.
    leanX: number('--tilt-ry', 0) / TILT_ANGLE + 0,
    leanY: -number('--tilt-rx', 0) / TILT_ANGLE + 0,
    shiftX: number('--tilt-shift-x', 0) / 100,
    shiftY: number('--tilt-shift-y', 0) / 100,
    zoom: number('--tilt-zoom', 1),
  };
}
