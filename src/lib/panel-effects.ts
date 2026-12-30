import type { z } from 'astro/zod';
import type { Motion, panel } from './schema';

/** A panel as its file has it (the editor's), or as the page gets it. */
type Panel = z.input<typeof panel>;

/** The two canvases a page is composed on. */
export type Canvas = 'desktop' | 'phone';

/**
 * What a panel has that was given the parallax and has no travel of its own: a small one,
 * the same for all (`gentleShift` in src/scripts/lib/phone-motion.ts). It is written like
 * this where a travel's numbers would be.
 */
export const GENTLE = 'gentle';

/** The width of the desktop canvas, in its own units (see layout.ts). */
const CANVAS = 1024;

/**
 * How a panel travels with the scroll on a canvas. A panel that says nothing has the
 * travel in its file, if there is one; `parallax: false` leaves that in the file and
 * stands the panel at its frame; `parallax: true` gives a panel without one the gentle.
 */
export function travelOf(item: Panel, canvas: Canvas): Motion | typeof GENTLE | undefined {
  const own = canvas === 'phone' ? item.phoneMotion : item.motion;
  if (item.type === 'copy') return own;
  if (item.parallax === false) return undefined;
  return own ?? (item.parallax ? GENTLE : undefined);
}

/**
 * Whether a travel is an arrival already: under way as the panel comes in, and anything
 * but straight up (it grows, turns, fades, slides in from a side, or hangs back). Ten
 * pixels more would not be seen in it, or would pull against it.
 */
function arrives(travel: Motion): boolean {
  if (travel.at) return false;
  const { x = 0, y = 0, scale = 100, fromScale = 100, rotate = 0, fromRotate = 0 } = travel;
  return (
    x !== 0 ||
    y > 0 ||
    scale !== 100 ||
    fromScale !== 100 ||
    rotate !== 0 ||
    fromRotate !== 0 ||
    travel.fade === true
  );
}

/**
 * Whether a picture or a video rises a little as it comes into the window
 * (src/scripts/rise.ts): each does, unless its travel is an arrival already. `rise` says
 * otherwise, either way.
 */
export function rises(item: Panel, canvas: Canvas): boolean {
  if (item.type === 'copy') return false;
  if (item.rise !== undefined) return item.rise;
  const travel = travelOf(item, canvas);
  return travel === undefined || travel === GENTLE || !arrives(travel);
}

/**
 * Whether a panel stands turned on either canvas (`angle`, `phoneAngle`). Such a panel is
 * the page's alone: a scene reads a thing's box as the window has it, upright, so no
 * canvas redraws its picture or its text, and it does not lean, which goes by that box too.
 */
export function turned(item: Panel): boolean {
  return Boolean(item.angle) || Boolean(item.phoneAngle);
}

/**
 * Why a panel cannot lean under the pointer, whatever it says:
 * - `controls`: a film, a clip with sound, a slideshow or a sequence has controls on it,
 *   which have to hold still under the pointer (and Vimeo's player keeps the pointer);
 * - `sides`: it runs off the page, and its sides would come away from the window's;
 * - `phone`: only phones show it, and they have no pointer;
 * - `turned`: it stands turned, and the lean goes by its upright box.
 */
export function cannotLean(
  item: Panel,
): 'copy' | 'controls' | 'sides' | 'phone' | 'turned' | undefined {
  if (item.type === 'copy') return 'copy';
  if (item.type !== 'image' && !(item.type === 'clip' && item.muted)) return 'controls';
  if (item.phoneOnly) return 'phone';
  if (turned(item)) return 'turned';
  const [left, , width] = item.frame;
  return left < 0 || left + width > CANVAS ? 'sides' : undefined;
}

/**
 * How a panel leans under the pointer (src/scripts/card-tilt.ts), if it does:
 * - `frame`: a whole picture or loop leans in its frame, and shifts a little behind it;
 * - `whole`: a drawing or a cut-out has no frame to be seen behind: it leans as it is.
 *
 * It is the page that leans; a canvas (`panelCard`, cards.ts) only adds the light.
 *
 * @param cutout The picture has see-through parts (`cutout` in src/data/images.json).
 */
export function leanOf(item: Panel, cutout = false): 'frame' | 'whole' | undefined {
  if (item.type === 'copy' || item.tilt === false || cannotLean(item)) return undefined;
  return cutout || (item.type === 'image' && /\.svg$/i.test(item.src)) ? 'whole' : 'frame';
}
