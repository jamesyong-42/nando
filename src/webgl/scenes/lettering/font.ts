/**
 * A font baked into a distance-field atlas by `pnpm font:atlas` (scripts/font-atlas.ts):
 * the picture, and where each character sits in it.
 */
export interface FontData {
  /** The font weight the atlas was drawn at. */
  weight: number;
  /** The picture's size in pixels. */
  width: number;
  height: number;
  /** Picture pixels per em. */
  size: number;
  /** The distance field spans this many picture pixels across an outline. */
  range: number;
  /** How far the font reaches above and below the baseline, in ems. */
  ascender: number;
  descender: number;
  /** Half the thickness of an upright stroke, in ems: how deep inside a letter its middle is. */
  stem: number;
  /** The deepest point inside any character, in ems: where strokes meet. */
  depth: number;
  /**
   * By code point: the box around the character in ems from its origin on the baseline
   * (left, top, right, bottom; y down), then the same box in picture pixels.
   */
  glyphs: Readonly<Record<string, readonly number[]>>;
}

/** One character's box: on the page in ems, and in the picture as 0…1 from its top-left. */
export interface Glyph {
  left: number;
  top: number;
  right: number;
  bottom: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** The character with this code point, if the atlas has it. */
export function glyphOf(font: FontData, code: number): Glyph | undefined {
  const [left, top, right, bottom, x0, y0, x1, y1] = font.glyphs[String(code)] ?? [];
  if (
    left === undefined ||
    top === undefined ||
    right === undefined ||
    bottom === undefined ||
    x0 === undefined ||
    y0 === undefined ||
    x1 === undefined ||
    y1 === undefined
  ) {
    return undefined;
  }
  return {
    left,
    top,
    right,
    bottom,
    u0: x0 / font.width,
    v0: y0 / font.height,
    u1: x1 / font.width,
    v1: y1 / font.height,
  };
}

/** How far the distance field reaches across an outline, in ems. */
export function fieldRange(font: FontData): number {
  return font.range / font.size;
}
