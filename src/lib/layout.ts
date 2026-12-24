/**
 * Conversions from the Readymag canvas to CSS.
 *
 * Desktop compositions are drawn on a 1024-unit canvas inside a 1034-unit page and
 * phone compositions on a 320-unit canvas. Horizontal values become percentages of
 * the `.composition` container and vertical values become container-query units
 * (cqw), so every collage keeps its proportions at any window width.
 */
import type { Rectangle } from './schema';

/** Canvas units per percent: 1024 desktop units = 100%. */
const DESKTOP_UNITS_PER_PERCENT = 10.24;
/** Canvas units per percent: 320 phone units = 100%. */
const PHONE_UNITS_PER_PERCENT = 3.2;

/** A length on the desktop canvas, in cqw. */
export function desktopCqw(units: number) {
  return `${units / DESKTOP_UNITS_PER_PERCENT}cqw`;
}

/** How many letters of a case study's awards go by in a second. */
const MARQUEE_PACE = 3.3;

/**
 * How long the awards under a case study's heading take to go round, in seconds: the
 * same pace whatever the list's length. `text` is what is repeated; the animation moves
 * two of them (see `.marquee-track` in case-study.css).
 */
export function marqueeSeconds(text: string) {
  return Math.round((2 * text.length) / MARQUEE_PACE);
}

/** A length on the phone canvas, in cqw. */
export function phoneCqw(units: number) {
  return `${units / PHONE_UNITS_PER_PERCENT}cqw`;
}

/** Custom properties that place an element on the desktop canvas (see layout.css). */
export function frameStyle([x, y, width, height]: Rectangle) {
  return {
    '--x': `${x / DESKTOP_UNITS_PER_PERCENT}%`,
    '--y': desktopCqw(y),
    '--width': `${width / DESKTOP_UNITS_PER_PERCENT}%`,
    '--aspect': String(width / height),
  };
}

/** Custom properties that place an element on the phone canvas. */
export function phoneFrameStyle([x, y, width, height]: Rectangle) {
  return {
    '--phone-x': `${x / PHONE_UNITS_PER_PERCENT}%`,
    '--phone-y': phoneCqw(y),
    '--phone-width': `${width / PHONE_UNITS_PER_PERCENT}%`,
    '--phone-height': phoneCqw(height),
  };
}

/**
 * Where the caption lies on a gallery card on phones: `captionPosition` is `[left, top,
 * width]` in percent of the card's own phone frame. The gallery deals its cards into one
 * another's places (src/scripts/lib/deal.ts), and those are not all of one size: a
 * caption at a card's foot keeps its distance to the foot, and every caption the width
 * its lines were set in.
 */
export function captionStyle({
  phoneFrame: [, , width, height],
  captionPosition: [left, top, wide] = [0, 0, 100],
}: {
  phoneFrame: Rectangle;
  captionPosition?: readonly [number, number, number] | undefined;
}) {
  return {
    '--caption-x': `${left}%`,
    '--caption-y': top > 50 ? `calc(100% - ${phoneCqw((height * (100 - top)) / 100)})` : `${top}%`,
    '--caption-width': phoneCqw((width * wide) / 100),
  };
}

/**
 * From where to where a phone heading's lettering reaches if its page does not say
 * (`phoneLayout.heading.ink`): the longest of the original's.
 */
const PHONE_HEADING_INK = [47, 580] as const;

/**
 * A phone heading as a link to its page carries it (`data-wash-phone`), for the wash to
 * bring with it on a phone (src/webgl/scenes/wash): where it is set and how far its
 * lettering reaches, in the order of `phoneHeadingStyle`, then the heading as written.
 */
export function phoneHeadingCarried(heading: {
  frame: Rectangle;
  ink?: readonly [number, number] | undefined;
  title: string;
}) {
  return `${[...heading.frame, ...(heading.ink ?? PHONE_HEADING_INK)].join(',')}|${heading.title}`;
}

/**
 * A phone heading's frame and the reach of its lettering, as plain numbers of canvas
 * units. Its lengths are worked out from the block it is set in, which is as tall as
 * the window, and the lettering is fitted into that (`--head-unit` in case-study.css).
 */
export function phoneHeadingStyle(
  [x, y, width, height]: Rectangle,
  [from, to]: readonly [number, number] = PHONE_HEADING_INK,
) {
  return {
    '--head-x': String(x),
    '--head-y': String(y),
    '--head-w': String(width),
    '--head-h': String(height),
    '--head-from': String(from),
    '--head-to': String(to),
  };
}

/**
 * Where a frame on the phone canvas begins once it is turned by `angle` degrees about its
 * middle and shown `scale` times its size (as a panel is before its travel starts).
 */
export function phoneTop([, y, width, height]: Rectangle, angle = 0, scale = 1) {
  const turn = (angle * Math.PI) / 180;
  const tall = Math.abs(width * Math.sin(turn)) + Math.abs(height * Math.cos(turn));
  return y + height / 2 - (tall * scale) / 2;
}

/**
 * Custom properties that show the `[left, top, width, height]` region of an image,
 * in percentages of the original artwork (see `.artwork.cropped` in media.css).
 */
export function cropStyle([x, y, width, height]: Rectangle = [0, 0, 100, 100], prefix = '') {
  return {
    [`--${prefix}left`]: `${(-x / width) * 100}%`,
    [`--${prefix}top`]: `${(-y / height) * 100}%`,
    [`--${prefix}w`]: `${10000 / width}%`,
    [`--${prefix}h`]: `${10000 / height}%`,
  };
}

/**
 * Where the ruled lines of a page that names none begin, and how far apart ruled lines
 * lie where a page does not say (canvas units): what the pages that name theirs use.
 */
export const RULED = { first: 1123, apart: 120.6, closest: 20 } as const;

/**
 * A page's ruled lines carried on through its whole height: the lines to add above the
 * ones it names and below them, at the distance those keep on average, from the top of
 * the canvas to `height`. The named lines stay where they are, and are not returned.
 */
export function carriedRules(rules: readonly number[] | undefined, height: number): number[] {
  const named = [...(rules ?? [])].sort((a, b) => a - b);
  const first = named[0] ?? RULED.first;
  const last = named.at(-1) ?? first;
  const kept = named.length > 1 ? (last - first) / (named.length - 1) : RULED.apart;
  const apart = Math.max(RULED.closest, kept);
  const more = named.length === 0 && first < height ? [first] : [];
  for (let y = first - apart; y > 0; y -= apart) if (y < height) more.push(y);
  for (let y = last + apart; y < height; y += apart) more.push(y);
  return more.map((y) => Math.round(y * 100) / 100).sort((a, b) => a - b);
}
