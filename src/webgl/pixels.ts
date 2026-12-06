/** A run of whole device pixels along one axis. */
export interface PixelSpan {
  start: number;
  length: number;
}

/**
 * The device pixels the browser paints a box in, along one axis. Chromium snaps both
 * edges of a box to the nearest device-pixel boundary, and a box with any size keeps
 * at least one pixel, so a 0.7 px rule is painted one full pixel thick.
 *
 * @param start Position in CSS px, e.g. from getBoundingClientRect().
 * @param length Size in CSS px.
 * @param ratio Device pixels per CSS px.
 */
export function snapToPixels(start: number, length: number, ratio: number): PixelSpan {
  const first = Math.round(start * ratio);
  const last = Math.round((start + length) * ratio);
  return { start: first, length: length > 0 ? Math.max(1, last - first) : 0 };
}
