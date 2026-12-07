/**
 * How much heavier than its outlines the browser paints text, in device pixels on each
 * side of a stroke. Apple's text rendering fattens letters by about this much, which
 * shows in running text; a canvas that draws the bare outlines would look lighter than
 * the HTML it stands in for. Measured in Chrome on macOS at 1× and 2×, from 42 px to
 * 114 px text. Elsewhere letters are painted as their outlines are.
 */
const APPLE_GROWTH = 0.28;
/**
 * Chromium draws letters larger than this many device pixels to the em straight from
 * their outlines, without the system's text rendering, and so without its extra weight.
 */
const OUTLINES_ABOVE = 256;

/**
 * @param size The font size, in device pixels.
 */
export function paintedGrowth(userAgent: string, size: number): number {
  if (size > OUTLINES_ABOVE) return 0;
  return /Mac OS X|Macintosh|iPhone|iPad/.test(userAgent) ? APPLE_GROWTH : 0;
}
