/**
 * Bakes the handwritten "this is" that the wash between pages puts before the heading it
 * carries (src/webgl/scenes/wash). Runs directly with Node's TypeScript support.
 *
 *   pnpm hand:atlas
 *
 * The words are the owner's own, drawn for Wonderful Mixes, where they are a picture on
 * the page (HAND in src/lib/wash-lead.ts). From that picture this writes:
 *
 * - src/assets/fonts/msdf/hand-this-is.png and .json: the words as distances to their
 *   edge, described as a font of one character, so that the wash's shader draws them as
 *   it draws a heading from its atlas;
 * - src/styles/components/wash-hand.css: the same words as a mask, for the page to
 *   paint them where no canvas does.
 *
 * All three are committed: only someone who changes the picture needs to run this.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { format, resolveConfig } from 'prettier';
import { HAND, HAND_CHARACTER } from '../src/lib/wash-lead.ts';
import { fieldOf, flatten, maskOf, pathsOf, strokesOf } from './lib/hand-field.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'src/assets/fonts/msdf');
const styles = path.join(root, 'src/styles/components/wash-hand.css');

/**
 * The words' em, in the picture's units: what makes their strokes about as thick, in
 * ems, as a heading's are. The shader's measures are in ems (how far a letter runs, how
 * much of it thins away), so the two letterings then behave alike.
 */
const EM = 32;
/** Picture pixels to a unit: a stroke is about eight across. */
const SCALE = 4;
/**
 * The distances reach RANGE / 2 picture pixels to either side of the edge: a tenth of
 * an em, as in the headings' atlas, which is how far the shader moves an edge.
 */
const RANGE = 28;
/** Room around the picture for that reach, in units. */
const ROOM = 4;
/** The outlines are followed in straight pieces no longer than this, in units. */
const STEP = 0.1;

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** A PNG with two channels a pixel, eight bits each: grey and opacity. */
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

const svg = readFileSync(path.join(root, 'public', HAND.src), 'utf8');
const [, , width, height] = HAND.frame;
const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
if (Number(box?.[1]) !== width || Number(box?.[2]) !== height) {
  throw new Error(`the picture is not ${width} × ${height} units: change HAND in wash-lead.ts`);
}
const paths = pathsOf(svg);
if (paths.length === 0) throw new Error('the picture has no paths');

const field = fieldOf(
  paths.map((d) => flatten(d, STEP)),
  width,
  height,
  ROOM,
  SCALE,
);
// As the headings' atlas keeps distances: half-way is the edge, more is inside. The same
// in both channels: handwriting has no sharp corners for a second kind of distance to keep.
const pixels = new Uint8Array(field.width * field.height * 2);
for (const [index, distance] of field.distances.entries()) {
  const level = Math.round(Math.min(1, Math.max(0, 0.5 + (distance * SCALE) / RANGE)) * 255);
  pixels[index * 2] = level;
  pixels[index * 2 + 1] = level;
}
const strokes = strokesOf(field);
const data = {
  weight: 0,
  width: field.width,
  height: field.height,
  size: SCALE * EM,
  range: RANGE,
  // Its one character is placed by its picture's top-left corner.
  ascender: 0,
  descender: round(height / EM, 5),
  stem: round(strokes.stem / EM, 4),
  depth: round(strokes.depth / EM, 4),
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
   (scripts/hand-atlas.ts) from the picture they are on Wonderful Mixes: do not edit. */
@layer components { :root { --wash-hand: ${maskOf(paths, width, height)}; } }
`,
    { ...(await resolveConfig(styles)), filepath: styles },
  ),
);
console.log(
  `hand-this-is: ${paths.length} strokes in ${field.width} × ${field.height} px; ` +
    `a stroke is ${round(strokes.stem * 2, 2)} units thick (${data.stem} em a side)`,
);
