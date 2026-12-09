/**
 * A picture's crop: the part of it its frame shows, as `[left, top, width, height]` in
 * percentages of the picture (`crop` in src/lib/schema.ts, `cropStyle()` in
 * src/lib/layout.ts). The page stretches that part over the frame, so the part must
 * have the frame's proportions or the picture is distorted: every function here keeps
 * that true.
 *
 * `frame` and `picture` are proportions, width over height.
 */
import type { Box } from './geometry.ts';

const tidy = (value: number) => Math.round(value * 1000) / 1000;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The largest part of the picture with the frame's proportions, in its middle: what a frame shows by itself. */
export function coverCrop(frame: number, picture: number): Box {
  const width = picture >= frame ? (100 * frame) / picture : 100;
  const height = picture >= frame ? 100 : (100 * picture) / frame;
  return [tidy((100 - width) / 2), tidy((100 - height) / 2), tidy(width), tidy(height)];
}

/** A part of the given width about the given middle, in the frame's proportions, inside the picture. */
function about(cx: number, cy: number, width: number, frame: number, picture: number): Box {
  const cover = coverCrop(frame, picture);
  const w = clamp(width, 1, cover[2]);
  const h = (w * picture) / frame;
  return [
    tidy(clamp(cx - w / 2, 0, 100 - w)),
    tidy(clamp(cy - h / 2, 0, 100 - h)),
    tidy(w),
    tidy(h),
  ];
}

/**
 * The crop for a frame whose proportions have changed: about the same middle and as
 * wide as before, where the picture has that much.
 */
export function fitCrop(crop: Box | undefined, frame: number, picture: number): Box {
  if (!crop) return coverCrop(frame, picture);
  return about(crop[0] + crop[2] / 2, crop[1] + crop[3] / 2, crop[2], frame, picture);
}

/** How far in the crop is: 1 shows as much of the picture as the frame can. */
export function zoomOf(crop: Box | undefined, frame: number, picture: number): number {
  if (!crop) return 1;
  return Math.max(1, Math.round((coverCrop(frame, picture)[2] / crop[2]) * 100) / 100);
}

/** The crop at another zoom, about its middle. */
export function withZoom(crop: Box | undefined, zoom: number, frame: number, picture: number): Box {
  const from = fitCrop(crop, frame, picture);
  const width = coverCrop(frame, picture)[2] / clamp(zoom, 1, 20);
  return about(from[0] + from[2] / 2, from[1] + from[3] / 2, width, frame, picture);
}

/**
 * The crop after the picture has been dragged inside its frame by `dx`, `dy`, in
 * fractions of the frame's width and height. Dragging right shows more of its left.
 */
export function panned(crop: Box, dx: number, dy: number): Box {
  const [x, y, w, h] = crop;
  return [tidy(clamp(x - dx * w, 0, 100 - w)), tidy(clamp(y - dy * h, 0, 100 - h)), w, h];
}

/** Whether a crop is just what the frame would show by itself: not worth writing down. */
export function plain(crop: Box, frame: number, picture: number): boolean {
  const cover = coverCrop(frame, picture);
  return crop.every((value, index) => Math.abs(value - (cover[index] ?? 0)) < 0.05);
}
