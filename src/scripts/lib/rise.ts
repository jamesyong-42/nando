import { progress } from '../../webgl/scenes/text/arrival';

/**
 * How far below its place a picture starts, in the canvas's units: ten pixels in a window
 * 1728 wide, and on a phone 390 wide. In units, so that it is as much of the picture in
 * every window.
 */
export const RISE = { desktop: 6, phone: 8 } as const;

/**
 * How far below its place a picture is, `since` seconds after it started, in CSS pixels.
 * The time and the ease are those of a letter that rises into its line (`DURATION` in
 * webgl/scenes/text/arrival.ts, `eased` in its material.ts).
 *
 * In whole device pixels, as the scroll's travel is: a card's canvas would be drawn soft
 * anywhere else.
 *
 * @param reach How far it rises in all, in CSS pixels.
 * @param ratio Device pixels per CSS pixel.
 */
export function riseAt(since: number, reach: number, ratio: number): number {
  const left = (1 - progress(0, since)) ** 3;
  return Math.round(reach * left * ratio) / ratio;
}

/** How far below its place a panel stands now, in CSS pixels. */
export function riseOf(panel: HTMLElement): number {
  return Number.parseFloat(panel.style.translate.split(' ')[1] ?? '') || 0;
}
