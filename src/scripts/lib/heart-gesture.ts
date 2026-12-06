export interface Point {
  x: number;
  y: number;
  time: number;
}

/**
 * Recognises a heart drawn with the mouse: two upper lobes, a central cleft and one
 * lower point, roughly closed, at least 100px across. Used by the cursor easter egg.
 */
export function isHeart(points: readonly Point[]): boolean {
  const start = points[0];
  const end = points.at(-1);
  if (points.length < 24 || !start || !end) return false;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const width = right - left;
  const height = bottom - top;
  const middle = (left + right) / 2;
  if (width < 100 || height < 100 || width / height < 0.65 || width / height > 1.7) return false;
  if (Math.hypot(end.x - start.x, end.y - start.y) > 0.23 * Math.hypot(width, height)) return false;
  const crown = points.filter((p) => p.y < top + 0.13 * height);
  const center = points.filter((p) => Math.abs(p.x - middle) < width * 0.07);
  const base = points.filter((p) => p.y > bottom - 0.06 * height);
  return (
    crown.some((p) => p.x < middle - 0.12 * width) &&
    crown.some((p) => p.x > middle + 0.12 * width) &&
    center.some((p) => p.y > top + height * 0.08 && p.y < top + height * 0.48) &&
    base.every((p) => Math.abs(p.x - middle) < width * 0.22)
  );
}
