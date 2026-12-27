/**
 * What the wash between pages puts before the heading it carries, so that the two read as
 * one sentence: "this is", and then the title. In the owner's own hand: he drew the words
 * for Wonderful Mixes, stroke by stroke, and then gave them to every page. The wash
 * writes them as it comes up, and takes them back as it takes the title home
 * (src/webgl/scenes/wash). They are in no page.
 *
 * `pnpm hand:atlas` (scripts/hand-atlas.ts) bakes his animated drawing into what the wash
 * draws from. Run it after changing the drawing or its size here.
 */
export const HAND = {
  /** The drawing, a path under public/. */
  src: '/media/site/identity/images/this-is.svg',
  /** How large it is, in its own units: its `viewBox`. */
  size: [220, 100],
  /**
   * Where it lies beside a desktop heading, in units of a page's canvas: [left, top,
   * width, height]. As he had it on Wonderful Mixes, but for its height: the words
   * rest on the top of the title's first letter, where he asked for them (December 2026),
   * no longer half-way down it. The rule in wash.css is worked out from this and from where
   * a heading is set.
   */
  frame: [155, 46, 96.8, 44],
} as const;

/** The one character of the "font" the words are baked as: a writing hand. */
export const HAND_CHARACTER = 0x270d;
