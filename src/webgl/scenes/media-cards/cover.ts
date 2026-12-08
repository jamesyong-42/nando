import type { PixelSpan } from '../../pixels';

/**
 * The part of a picture that shows in a frame: a point of the frame, measured from its
 * middle in frame widths and heights, is scaled by `x` and `y` and laid on the picture
 * around `centreX`, `centreY` (0…1 across and down the picture).
 */
export interface Fit {
  x: number;
  y: number;
  centreX: number;
  centreY: number;
}

/**
 * `object-fit: cover`: the picture fills the frame around its own middle. One of the
 * two shares is always 1; the other side is cropped equally at both ends.
 *
 * @param frame Width / height of the frame.
 * @param media Width / height of the picture.
 */
export function coverFit(frame: number, media: number): Fit {
  const middle = { centreX: 0.5, centreY: 0.5 };
  if (!(frame > 0) || !(media > 0)) return { x: 1, y: 1, ...middle };
  return { x: Math.min(1, frame / media), y: Math.min(1, media / frame), ...middle };
}

/**
 * A cropped picture (`.artwork.cropped`, media.css): the page stretches it over a box
 * that starts `left`, `top` from the frame's corner and is `width` by `height`, all in
 * percent of the frame, as `cropStyle()` writes them. Undefined if any is missing.
 */
export function cropFit(left: number, top: number, width: number, height: number): Fit | undefined {
  if (![left, top].every(Number.isFinite) || !(width > 0) || !(height > 0)) return undefined;
  return {
    x: 100 / width,
    y: 100 / height,
    centreX: (50 - left) / width,
    centreY: (50 - top) / height,
  };
}

/** The device pixels a box is painted in, across and down (see pixels.ts). */
export interface PixelBox {
  x: PixelSpan;
  y: PixelSpan;
}

/**
 * A picture as the page paints it: Chromium stretches it over the whole device pixels
 * of its box (the box of a cropped picture, or the one `object-fit: cover` gives it,
 * see `coverBox`), which are not quite the box that `cropFit` and `coverFit` reckon
 * with. The canvas covers the frame's pixels; this is the part of the picture that lies
 * in them. Undefined if either box is empty.
 */
export function paintedFit(frame: PixelBox, picture: PixelBox): Fit | undefined {
  if ([frame.x, frame.y, picture.x, picture.y].some((span) => !(span.length > 0))) return undefined;
  return {
    x: frame.x.length / picture.x.length,
    y: frame.y.length / picture.y.length,
    centreX: (frame.x.start + frame.x.length / 2 - picture.x.start) / picture.x.length,
    centreY: (frame.y.start + frame.y.length / 2 - picture.y.start) / picture.y.length,
  };
}

/** A box in CSS pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The box `object-fit: cover` gives a picture in a frame: the picture's shape, around
 * the frame's middle, just large enough to cover it.
 *
 * @param media Width / height of the picture.
 */
export function coverBox(frame: Box, media: number): Box {
  if (!(frame.width > 0) || !(frame.height > 0) || !(media > 0)) return frame;
  const width = Math.max(frame.width, frame.height * media);
  const height = Math.max(frame.height, frame.width / media);
  return {
    left: frame.left + (frame.width - width) / 2,
    top: frame.top + (frame.height - height) / 2,
    width,
    height,
  };
}

/**
 * A length as Chromium lays it out, in 64ths of a CSS pixel. Whether a box's edge
 * falls on this device pixel or the next is decided on these, and many an edge lies
 * exactly half-way: reckoned in floating point, it would fall either way.
 */
export function layoutUnits(pixels: number): number {
  return Math.round(pixels * 64) / 64;
}
