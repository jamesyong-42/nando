/**
 * Inner parallax for gallery cards: the media drifts vertically inside its frame as
 * the frame crosses the viewport, so it seems to sit a little behind the page.
 */

/** How far the media travels each way, as a fraction of its frame's height. */
export const INNER_TRAVEL = 0.24;

/**
 * Where a frame is on its way through the viewport: −1 as its top edge enters at the
 * bottom, 0 when it is centred, 1 as its bottom edge leaves at the top.
 */
export function innerProgress(top: number, height: number, viewportHeight: number): number {
  const span = (viewportHeight + height) / 2;
  if (span <= 0) return 0;
  const progress = (viewportHeight / 2 - (top + height / 2)) / span;
  return Math.max(-1, Math.min(1, progress));
}

/**
 * The custom properties read by the card media (gallery.css): whole values for
 * `translate` and `scale`, because those must stay `none` while the effect is off.
 * The media is scaled up just enough that its edges never show, and lags behind its
 * frame: it starts high and ends low.
 */
export function innerStyle(progress: number, travel = INNER_TRAVEL) {
  return {
    '--inner-shift': `0 ${(progress * travel * 100).toFixed(3)}%`,
    '--inner-scale': (1 + 2 * travel).toFixed(3),
  };
}

/** The properties `innerStyle` sets, for clearing them again. */
export const INNER_PROPERTIES = ['--inner-shift', '--inner-scale'] as const;

/**
 * Reads the parallax back from a card: how far the media is shifted, in frame heights,
 * and its scale. Without the effect that is no shift at scale 1.
 */
export function readInner(card: HTMLElement): { shift: number; scale: number } {
  const percent = Number.parseFloat(
    card.style.getPropertyValue('--inner-shift').split(' ')[1] ?? '',
  );
  const scale = Number.parseFloat(card.style.getPropertyValue('--inner-scale'));
  return {
    shift: Number.isFinite(percent) ? percent / 100 : 0,
    scale: Number.isFinite(scale) ? scale : 1,
  };
}
