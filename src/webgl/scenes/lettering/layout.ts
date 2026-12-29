/**
 * Lettering as geometry: the characters the page set, turned into the boxes a shader
 * draws them in. Pure, so it can be tested without a browser.
 */
import { glyphOf, type FontData } from './font';

/** One character as the page set it. */
export interface Placement {
  /** The code point drawn (after `text-transform`). */
  code: number;
  /** Its origin: the left end of its advance, on the baseline. CSS pixels. */
  x: number;
  baseline: number;
  /** The font size, in CSS pixels. */
  size: number;
}

/** A run of characters on one baseline. */
export interface Line {
  /** Its baseline, and the left and right ends of its characters' boxes. CSS pixels. */
  baseline: number;
  left: number;
  right: number;
  /** Its characters: the first one's place among those drawn, and how many there are. */
  first: number;
  count: number;
}

/** Two triangles per character, ready for a `BufferGeometry`. */
export interface Quads {
  /** Corners in CSS pixels (x, y, 0), y down. */
  positions: Float32Array;
  /** Where each corner is in the atlas. */
  uvs: Float32Array;
  /** Each character's place in reading order, 0…1, repeated on its four corners. */
  orders: Float32Array;
  /**
   * The point a character is moved and scaled about as a whole: the middle of its box,
   * on its baseline (x, y), repeated on its four corners.
   */
  anchors: Float32Array;
  indices: Uint16Array;
  /** The lines the characters stand on, in reading order. */
  lines: Line[];
  /** The box around all of it, in CSS pixels. */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Baselines closer than this share of the font size are one line. */
const SAME_LINE = 0.25;

const isSpace = (code: number) => /\s/u.test(String.fromCodePoint(code));

/** Whether a character is drawn: spaces are not, and have no box among the quads. */
export const isDrawn = (code: number) => !isSpace(code);

/**
 * The character a text shows for `character`, given its `text-transform`. Undefined
 * where that is not a single character (ß in capitals is SS), which the page's own
 * layout cannot be matched to one by one.
 */
export function shownCharacter(character: string, transform: string): string | undefined {
  const shown = transform === 'uppercase' ? character.toUpperCase() : character;
  const first = shown.codePointAt(0);
  return first !== undefined && String.fromCodePoint(first) === shown ? shown : undefined;
}

/**
 * The box a character stands in, of those a `Range` around it reports: the first that
 * has a width, or the last where none has (a space at a line's end). Undefined where
 * there is none.
 *
 * Chromium reports one. Safari 26 reports two for the first character of a line that
 * was broken inside a word, or by a line break of the text's own: an empty box at the
 * end of the line above, then the character's. Drawn on the first of them, every such
 * line's first letter hangs on the end of the line before it.
 */
export function ownBox<Box extends { width: number }>(boxes: Iterable<Box>): Box | undefined {
  let last: Box | undefined;
  for (const box of boxes) {
    if (box.width > 0) return box;
    last = box;
  }
  return last;
}

/**
 * Boxes for the characters at `placements`. Spaces draw nothing. Undefined if the font
 * lacks one of the others: then the lettering has to stay HTML.
 */
export function buildQuads(placements: readonly Placement[], font: FontData): Quads | undefined {
  const drawn = placements.filter(({ code }) => isDrawn(code));
  const count = drawn.length;
  const quads: Quads = {
    positions: new Float32Array(count * 12),
    uvs: new Float32Array(count * 8),
    orders: new Float32Array(count * 4),
    anchors: new Float32Array(count * 8),
    indices: new Uint16Array(count * 6),
    lines: [],
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };
  for (const [index, { code, x, baseline, size }] of drawn.entries()) {
    const glyph = glyphOf(font, code);
    if (!glyph) return undefined;
    const left = x + glyph.left * size;
    const right = x + glyph.right * size;
    const top = baseline + glyph.top * size;
    const bottom = baseline + glyph.bottom * size;
    // Corners: top-left, top-right, bottom-left, bottom-right.
    quads.positions.set(
      [left, top, 0, right, top, 0, left, bottom, 0, right, bottom, 0],
      index * 12,
    );
    quads.uvs.set(
      [glyph.u0, glyph.v0, glyph.u1, glyph.v0, glyph.u0, glyph.v1, glyph.u1, glyph.v1],
      index * 8,
    );
    quads.orders.fill(count > 1 ? index / (count - 1) : 0, index * 4, index * 4 + 4);
    const middle = (left + right) / 2;
    quads.anchors.set(
      [middle, baseline, middle, baseline, middle, baseline, middle, baseline],
      index * 8,
    );
    // A character well above or below the one before starts a new line.
    const line = quads.lines.at(-1);
    if (line && Math.abs(baseline - line.baseline) < size * SAME_LINE) {
      line.left = Math.min(line.left, left);
      line.right = Math.max(line.right, right);
      line.count++;
    } else {
      quads.lines.push({ baseline, left, right, first: index, count: 1 });
    }
    const corner = index * 4;
    quads.indices.set(
      [corner, corner + 2, corner + 1, corner + 1, corner + 2, corner + 3],
      index * 6,
    );
    quads.left = Math.min(quads.left, left);
    quads.top = Math.min(quads.top, top);
    quads.right = Math.max(quads.right, right);
    quads.bottom = Math.max(quads.bottom, bottom);
  }
  return quads;
}
