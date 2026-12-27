import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import hand from '../../../assets/fonts/msdf/hand-this-is.json';
import light from '../../../assets/fonts/msdf/space-grotesk-312.json';
import { drawingOf } from '../../../lib/drawing';
import { HAND, HAND_CHARACTER } from '../../../lib/wash-lead';
import { buildQuads } from './layout';
import { fieldRange, glyphOf } from './font';
import { handPlacement, handWidth } from './hand';

const file = (path: string) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));
const [left, top, wide, high] = HAND.frame;

describe('the handwritten words of the wash, baked as a font', () => {
  it('has its one character, as large as the picture with the same room on every side', () => {
    const glyph = glyphOf(hand, HAND_CHARACTER);
    expect(glyph).toBeDefined();
    if (!glyph) return;
    expect(glyph.left).toBeCloseTo(glyph.top, 5);
    // The picture's own proportions, without the room.
    const width = glyph.right + glyph.left;
    const height = glyph.bottom + glyph.top;
    expect(width / height).toBeCloseTo(wide / high, 3);
    expect([glyph.u0, glyph.v0, glyph.u1, glyph.v1]).toEqual([0, 0, 1, 1]);
  });

  it('keeps distances as far from the edge as the headings do, and has room for them', () => {
    expect(fieldRange(hand)).toBeGreaterThanOrEqual(fieldRange(light));
    expect(-(glyphOf(hand, HAND_CHARACTER)?.left ?? 0)).toBeGreaterThanOrEqual(
      fieldRange(hand) / 2,
    );
  });

  it('has strokes about as thick as a heading’s', () => {
    expect(hand.stem).toBeGreaterThan(0.02);
    expect(hand.stem).toBeLessThan(0.04);
  });

  it('is the picture as it is stored', () => {
    const picture = readFileSync(file('src/assets/fonts/msdf/hand-this-is.png'));
    expect(picture.readUInt32BE(16)).toBe(hand.width);
    expect(picture.readUInt32BE(20)).toBe(hand.height);
  });

  it('is drawn where the page lays the words out', () => {
    const box = { left: 120.25, top: 300.5, width: 157 };
    const placement = handPlacement(hand, box);
    expect(placement).toBeDefined();
    if (!placement) return;
    const quads = buildQuads([placement], hand);
    const room = -(glyphOf(hand, HAND_CHARACTER)?.left ?? 0) * placement.size;
    expect(quads?.left).toBeCloseTo(box.left - room, 3);
    expect(quads?.top).toBeCloseTo(box.top - room, 3);
    expect(quads?.right).toBeCloseTo(box.left + box.width + room, 3);
    expect(quads?.bottom).toBeCloseTo(box.top + (box.width * high) / wide + room, 2);
    expect(handWidth(hand)).toBeCloseTo(box.width / placement.size, 5);
  });

  it('is nothing in a box without a width, or from a font without the character', () => {
    expect(handPlacement(hand, { left: 0, top: 0, width: 0 })).toBeUndefined();
    expect(handPlacement(light, { left: 0, top: 0, width: 100 })).toBeUndefined();
  });
});

describe('the rules that place the words', () => {
  const css = readFileSync(file('src/styles/components/wash.css'), 'utf8');
  it('are worked out from where they would lie on a page', () => {
    expect(css).toContain(`--hand-w: calc(${wide} / 10.24 / 12.695 * 1em * var(--hand-grown));`);
    expect(css).toContain(`--hand-h: calc(${high} / 10.24 / 12.695 * 1em * var(--hand-grown));`);
    expect(css).toContain(`--hand-x: calc((${left} / 10.24 - 18.16) / 12.695 * 1em);`);
    expect(css).toContain(
      `--hand-y: calc(((${top} + ${high} * 0.65) / 10.24 - 5.95) / 12.695 * 1em`,
    );
    // As large as the drawing, whichever way it is measured.
    expect(wide / high).toBeCloseTo(HAND.size[0] / HAND.size[1], 5);
  });

  it('and from where a heading is set', () => {
    const heading = readFileSync(file('src/styles/components/case-study.css'), 'utf8');
    const rule = /:is\(\.case-header h1, \.wash-title\) \{[^}]+\}/.exec(heading)?.[0] ?? '';
    expect(rule).toContain('left: 18.16%;');
    expect(rule).toContain('top: 5.95cqw;');
    expect(rule).toContain('font-size: 12.695cqw;');
  });

  it('have a mask that is the drawing', () => {
    const mask = readFileSync(file('src/styles/components/wash-hand.css'), 'utf8');
    const { letters } = drawingOf(readFileSync(file(`public${HAND.src}`), 'utf8'));
    const strokes = letters.flatMap((letter) => letter.strokes);
    expect(mask.match(/%3Cpath /g)?.length).toBe(strokes.length);
    for (const { d } of strokes) expect(mask).toContain(`d='${d}'`);
  });
});
