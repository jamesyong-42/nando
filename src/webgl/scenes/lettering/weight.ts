/**
 * How much heavier than its outlines the browser paints text, in device pixels on each
 * side of a stroke. Apple's text rendering fattens letters by about this much at every
 * size, which shows in running text; a canvas that draws the bare outlines would look
 * lighter than the HTML it stands in for. Measured in Chrome on macOS at 1× and 2×, from
 * 42 px to 114 px text. Elsewhere letters are painted as their outlines are.
 */
const APPLE_GROWTH = 0.28;

export function paintedGrowth(userAgent: string): number {
  return /Mac OS X|Macintosh|iPhone|iPad/.test(userAgent) ? APPLE_GROWTH : 0;
}
