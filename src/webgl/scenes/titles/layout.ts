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

/** Two triangles per character, ready for a `BufferGeometry`. */
export interface Quads {
  /** Corners in CSS pixels (x, y, 0), y down. */
  positions: Float32Array;
  /** Where each corner is in the atlas. */
  uvs: Float32Array;
  /** Each character's place in reading order, 0…1, repeated on its four corners. */
  orders: Float32Array;
  indices: Uint16Array;
  /** The box around all of it, in CSS pixels. */
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const isSpace = (code: number) => /\s/u.test(String.fromCodePoint(code));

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
 * Boxes for the characters at `placements`. Spaces draw nothing. Undefined if the font
 * lacks one of the others: then the lettering has to stay HTML.
 */
export function buildQuads(placements: readonly Placement[], font: FontData): Quads | undefined {
  const drawn = placements.filter(({ code }) => !isSpace(code));
  const count = drawn.length;
  const quads: Quads = {
    positions: new Float32Array(count * 12),
    uvs: new Float32Array(count * 8),
    orders: new Float32Array(count * 4),
    indices: new Uint16Array(count * 6),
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
