/**
 * The side works (src/pages/side-works, src/data/works.json): where each stands. They
 * follow one another down the page, on the gallery's columns, a wide one over two of
 * them; none is ever beside another, so none can come to lie over another.
 */
import { CARD, COLUMNS } from './gallery.ts';

/** The page's address, and the folder of its media: a name no case study may take. */
export const SIDE_WORKS = 'side-works';

/** Wider than this for its height, a work takes two columns. */
const WIDE = 1.15;
/** The columns narrow works stand on, one after another, and those wide ones start on. */
const NARROW_ON = [2, 0, 1] as const;
const WIDE_ON = [0, 1] as const;

/** A narrow work is no higher than this: it leaves the window room, and itself room to grow. */
const TALLEST = 420;

/** The phone canvas: its margin, and how wide and how high a narrow work is there at most. */
const PHONE = { canvas: 320, margin: 20, narrow: 200, tallest: 300 } as const;

/**
 * How much further than the page each goes with the scroll, as a share of its distance
 * from the window's middle: one a little faster, the next a little slower.
 */
const SPEEDS = [0.05, -0.03, 0.03, -0.04] as const;

export interface WorkPlace {
  /** The left edge and the width, in units of the canvas. */
  desktop: readonly [left: number, width: number];
  phone: readonly [left: number, width: number];
  speed: number;
}

/** Whether a file is a video, by its name. */
export const isVideo = (src: string) => /\.(mp4|webm)$/i.test(src);

/** Where the works stand, by their proportions (width over height), in their order. */
export function placeWorks(ratios: readonly number[]): WorkPlace[] {
  let narrow = 0;
  let wide = 0;
  return ratios.map((ratio, index) => {
    const isWide = ratio > WIDE;
    const column = isWide
      ? WIDE_ON[wide++ % WIDE_ON.length]
      : NARROW_ON[narrow++ % NARROW_ON.length];
    const left = COLUMNS[column ?? 0];
    const across = isWide
      ? COLUMNS[1] - COLUMNS[0] + CARD.width
      : Math.min(CARD.width, TALLEST * ratio);
    const narrowed = Math.min(PHONE.narrow, PHONE.tallest * ratio);
    return {
      desktop: [left, across],
      phone: isWide
        ? [PHONE.margin, PHONE.canvas - 2 * PHONE.margin]
        : [index % 2 === 0 ? PHONE.margin : PHONE.canvas - PHONE.margin - narrowed, narrowed],
      speed: SPEEDS[index % SPEEDS.length] ?? 0,
    };
  });
}
