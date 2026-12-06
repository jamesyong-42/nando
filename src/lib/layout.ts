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
