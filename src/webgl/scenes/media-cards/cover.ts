/**
 * `object-fit: cover` as a scale: the share of a picture's width and height that shows
 * in a frame. One of the two is always 1; the other side is cropped equally at both ends.
 *
 * @param frame Width / height of the frame.
 * @param media Width / height of the picture.
 */
export function coverFit(frame: number, media: number): { x: number; y: number } {
  if (!(frame > 0) || !(media > 0)) return { x: 1, y: 1 };
  return { x: Math.min(1, frame / media), y: Math.min(1, media / frame) };
}
