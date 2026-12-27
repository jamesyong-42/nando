/**
 * Bakes the handwritten "this is" that the wash between pages puts before the heading it
 * carries (src/webgl/scenes/wash). Runs directly with Node's TypeScript support.
 *
 *   pnpm hand:atlas
 *
 * The words are the owner's own: an animated drawing, stroke by stroke (HAND in
 * src/lib/wash-lead.ts). From it this writes:
 *
 * - src/assets/fonts/msdf/hand-this-is.png and .json: the words as distances to their
 *   edge, and when his pen gets to each place, described as a font of one character, so
 *   that the wash's shader draws them as it draws a heading from its atlas, and writes
 *   them as he does;
 * - src/styles/components/wash-hand.css: the same words as a mask, for the page to
 *   paint them where no canvas does.
 *
 * All three are committed: only someone who changes the drawing needs to run this.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { format, resolveConfig } from 'prettier';
import { drawingOf } from '../src/lib/drawing.ts';
import { HAND, HAND_CHARACTER } from '../src/lib/wash-lead.ts';
import { fieldOf, maskOf } from './lib/hand-field.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'src/assets/fonts/msdf');
const styles = path.join(root, 'src/styles/components/wash-hand.css');

/**
 * The words' em, in the drawing's units: what makes their strokes about as thick, in
 * ems, as a heading's are. The shader's measures are in ems (how far a letter runs), so
 * the two letterings then behave alike.
 */
const EM = 75;
/** Picture pixels to a unit: a stroke is nine across. */
const SCALE = 2;
/**
 * The distances reach RANGE / 2 picture pixels to either side of the edge: a tenth of
 * an em, as in the headings' atlas, which is how far the shader moves an edge.
 */
const RANGE = 32;
/** Room around the picture for that reach, in units. */
const ROOM = 8;
/** The lines are followed in straight pieces no longer than this, in units. */
const STEP = 0.25;
/**
 * The first place the pen touches is this far into the writing, and the last as far from
 * its end: so there is nothing before it starts, and all of it, to the pixel, when it is
 * done, whatever the shader has to take off a line that ends there.
 */
const MARGIN = 0.06;

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** A PNG with two channels a pixel, eight bits each: what it calls grey and opacity. */
function png(width: number, height: number, pixels: Uint8Array): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // Eight bits a channel, grey with opacity; the usual compression, filter and no interlace.
  header.set([8, 4, 0, 0, 0], 8);
  // Each row starts with its filter: none.
  const rows = Buffer.alloc(height * (1 + width * 2));
  for (let row = 0; row < height; row++) {
    rows.set(pixels.subarray(row * width * 2, (row + 1) * width * 2), row * (1 + width * 2) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const drawing = drawingOf(readFileSync(path.join(root, 'public', HAND.src), 'utf8'));
const [width, height] = HAND.size;
if (drawing.viewBox !== `0 0 ${width} ${height}`) {
  throw new Error(`the drawing is not ${width} × ${height} units: change HAND in wash-lead.ts`);
}
const strokes = drawing.letters.flatMap((letter) => letter.strokes);

const field = fieldOf(strokes, width, height, ROOM, SCALE, STEP);
// As the headings' atlas keeps distances: half-way is the edge, more is inside. And beside
// each, where the headings keep a second kind of distance, when the pen gets there.
const pixels = new Uint8Array(field.width * field.height * 2);
const level = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 255);
for (const [index, distance] of field.distances.entries()) {
  const inside = level(0.5 + (distance * SCALE) / RANGE);
  pixels[index * 2] = inside;
  // (Out of reach of the ink it says nothing, and the file is half as large.)
  if (inside > 0) {
    pixels[index * 2 + 1] = level(MARGIN + (field.times[index] ?? 0) * (1 - 2 * MARGIN));
  }
}
/** Half a stroke's thickness: of the usual one, and of the thickest. */
const pens = strokes.map((stroke) => stroke.width / 2).sort((a, b) => a - b);
const stem = pens[Math.floor(pens.length / 2)] ?? 0;
const depth = pens.at(-1) ?? 0;
const data = {
  weight: 0,
  width: field.width,
  height: field.height,
  size: SCALE * EM,
  range: RANGE,
  // Its one character is placed by its picture's top-left corner.
  ascender: 0,
  descender: round(height / EM, 5),
  stem: round(stem / EM, 4),
  depth: round(depth / EM, 4),
  glyphs: {
    [String(HAND_CHARACTER)]: [
      round(-ROOM / EM, 5),
      round(-ROOM / EM, 5),
      round((width + ROOM) / EM, 5),
      round((height + ROOM) / EM, 5),
      0,
      0,
      field.width,
      field.height,
    ],
  },
};

const json = path.join(output, 'hand-this-is.json');
writeFileSync(
  json,
  await format(JSON.stringify(data), { ...(await resolveConfig(json)), filepath: json }),
);
writeFileSync(path.join(output, 'hand-this-is.png'), png(field.width, field.height, pixels));
writeFileSync(
  styles,
  await format(
    `/* The wash's handwritten words as a mask (wash.css). Written by \`pnpm hand:atlas\`
   (scripts/hand-atlas.ts) from the owner's drawing of them: do not edit. */
@layer components { :root { --wash-hand: ${maskOf(strokes, width, height)}; } }
`,
    { ...(await resolveConfig(styles)), filepath: styles },
  ),
);
console.log(
  `hand-this-is: ${strokes.length} strokes in ${field.width} × ${field.height} px; ` +
    `a stroke is ${round(stem * 2, 2)} units thick (${data.stem} em a side)`,
);
