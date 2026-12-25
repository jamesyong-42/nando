/**
 * What the wash between pages puts before the heading it carries, so that the two read as
 * one sentence: "this is", and then the title. In the owner's own hand: the words he wrote
 * beside the heading of Wonderful Mixes, where they are a picture on the page. The wash
 * has them beside every heading, where that page has them beside its own (wash.css), and
 * they dissolve as it takes the title home (src/webgl/scenes/wash).
 *
 * `pnpm hand:atlas` (scripts/hand-atlas.ts) bakes the picture into what the wash draws
 * from. Run it after changing the picture or these numbers.
 */
export const HAND = {
  /** The picture, a path under public/. */
  src: '/media/projects/wonderful-mixes/images/this-is.svg',
  /**
   * Where it lies on that page's desktop canvas, in units [left, top, width, height]. The
   * wash's rule in wash.css is worked out from this and from where a heading is set.
   */
  frame: [155, 117, 94, 43],
} as const;

/** The one character of the "font" the words are baked as: a writing hand. */
export const HAND_CHARACTER = 0x270d;

/**
 * Whether a panel is the words in the place the wash has them: on such a page the wash's
 * words come to lie on the page's own, and stay. Moved, turned or set travelling, the
 * panel is a picture like any other, and the wash's words dissolve as everywhere else.
 */
export function isHandInPlace(panel: {
  type: string;
  src?: string | undefined;
  frame: readonly number[];
  phoneOnly?: boolean | undefined;
  motion?: unknown;
  parallax?: boolean | undefined;
  crop?: unknown;
}): boolean {
  return (
    panel.type === 'image' &&
    panel.src === HAND.src &&
    !panel.phoneOnly &&
    panel.motion === undefined &&
    panel.parallax !== true &&
    panel.crop === undefined &&
    HAND.frame.every((value, index) => panel.frame[index] === value)
  );
}
