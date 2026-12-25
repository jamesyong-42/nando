import { describe, expect, it } from 'vitest';
import light from '../../../assets/fonts/msdf/space-grotesk-312.json';
import regular from '../../../assets/fonts/msdf/space-grotesk-400.json';
import medium from '../../../assets/fonts/msdf/space-grotesk-450.json';
import bold from '../../../assets/fonts/msdf/space-grotesk-700.json';
import { WASH_LEAD } from '../../../lib/wash-lead';
import { fieldRange, glyphOf, type FontData } from './font';

/** The weights titles are set in, in capitals, and the weights of running text. */
const titles: FontData[] = [light, bold];
const text: FontData[] = [regular, medium];
const fonts: FontData[] = [...titles, ...text];

describe('the baked fonts', () => {
  it('have every capital, digit and the punctuation titles use', () => {
    for (const font of fonts) {
      for (const character of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&,.!?’‘-–') {
        expect(glyphOf(font, character.codePointAt(0) ?? 0), character).toBeDefined();
      }
    }
  });

  it('have what the wash puts before the headings it carries', () => {
    for (const character of WASH_LEAD.toUpperCase().replaceAll(' ', '')) {
      expect(glyphOf(light, character.codePointAt(0) ?? 0), character).toBeDefined();
    }
  });

  it('have no lower case in the title weights: such lettering keeps its HTML', () => {
    for (const font of titles) expect(glyphOf(font, 0x61)).toBeUndefined();
  });

  it('have lower case and accents in the weights of running text', () => {
    for (const font of text) {
      for (const character of 'abcdefghijklmnopqrstuvwxyzáçéñöü$“”…') {
        expect(glyphOf(font, character.codePointAt(0) ?? 0), character).toBeDefined();
      }
    }
  });

  it('place each character inside the picture, with room for the distance field', () => {
    for (const font of fonts) {
      const margin = fieldRange(font) / 2;
      for (const code of Object.keys(font.glyphs)) {
        const glyph = glyphOf(font, Number(code));
        if (!glyph) throw new Error(`no glyph ${code}`);
        expect(glyph.u0).toBeGreaterThanOrEqual(0);
        expect(glyph.v0).toBeGreaterThanOrEqual(0);
        expect(glyph.u1).toBeLessThanOrEqual(1);
        expect(glyph.v1).toBeLessThanOrEqual(1);
        expect(glyph.u1).toBeGreaterThan(glyph.u0);
        expect(glyph.v1).toBeGreaterThan(glyph.v0);
        // The box is wider and taller than the letter by the field on either side.
        expect(glyph.right - glyph.left).toBeGreaterThan(margin * 2);
        expect(glyph.bottom - glyph.top).toBeGreaterThan(margin * 2);
      }
    }
  });

  it('sit on the baseline: a capital H reaches from the cap height down to it', () => {
    for (const font of fonts) {
      const margin = fieldRange(font) / 2;
      const h = glyphOf(font, 0x48);
      if (!h) throw new Error('no H');
      expect(h.bottom - margin).toBeCloseTo(0, 1);
      expect(h.top + margin).toBeCloseTo(-0.7, 1);
    }
  });

  it('know how thick their strokes are, within what the distance field can tell', () => {
    for (const font of fonts) {
      expect(font.stem).toBeGreaterThan(0.02);
      expect(font.depth).toBeGreaterThanOrEqual(font.stem);
      expect(font.depth).toBeLessThan(fieldRange(font) / 2);
    }
    expect(bold.stem).toBeGreaterThan(light.stem);
    expect(medium.stem).toBeGreaterThan(regular.stem);
  });
});

describe('glyphOf', () => {
  it('is undefined for a malformed entry', () => {
    const font: FontData = { ...bold, glyphs: { 65: [0, 0, 1] } };
    expect(glyphOf(font, 65)).toBeUndefined();
  });
});
