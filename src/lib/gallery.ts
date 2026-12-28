/**
 * The home gallery as a design: the grid its cards stand on, how they travel with the
 * scroll, and where the list under them begins on a phone. The page (Home.astro) and the
 * editor (editor/lib/gallery.ts) both go by it.
 */
import type { Motion, Rectangle } from './schema.ts';

/** The three columns of the desktop's canvas, by their left edges, and a card's size. */
export const COLUMNS = [26.5, 362, 697.5] as const;
export const CARD = { width: 300, height: 514 } as const;
/**
 * From the top of a card to the top of the next in its column: five of the ruled lines'
 * distances (120.6 units), so that a column keeps step with the lines behind it.
 */
export const PITCH = 603;

/**
 * How far a column's cards travel as they come up the window, and how fast: one is slower
 * than the next, and none is fast (at its quickest a card goes 1.3 times as fast as the
 * page). All the cards of a column travel alike. Each starts as it comes in, after the one
 * above it: so they only ever draw apart on the way, and never run into each other.
 */
const TRAVELS: readonly Motion[] = [
  { y: -80, speed: 0.1 },
  { y: -200, speed: 0.2 },
  { y: -140, speed: 0.15 },
];

/** The travel of a card at `frame`: that of the column its middle is in. */
export function travelAt([left, , width]: Rectangle): Motion | undefined {
  const middle = left + width / 2;
  const away = COLUMNS.map((column) => Math.abs(column + CARD.width / 2 - middle));
  return TRAVELS[away.indexOf(Math.min(...away))];
}

/** On phones: how far apart two cards are, and the list from the last of them. */
export const PHONE_APART = 110;

/** Where the list under the cards begins on a phone's canvas. */
export function phoneListTop({
  featured,
  statementPhoneFrame,
}: {
  featured: readonly { phoneFrame: Rectangle; desktopOnly?: boolean | undefined }[];
  statementPhoneFrame: Rectangle;
}): number {
  const boxes = featured.filter((card) => !card.desktopOnly).map((card) => card.phoneFrame);
  return Math.max(...[...boxes, statementPhoneFrame].map(([, y, , h]) => y + h)) + PHONE_APART;
}
