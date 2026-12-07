/**
 * Bakes the distance-field atlases the WebGL layer draws lettering from
 * (src/webgl/scenes/titles). Runs directly with Node's TypeScript support.
 *
 *   pnpm font:atlas
 *
 * For each weight in WEIGHTS it writes a picture and a description of where each
 * character sits in it to src/assets/fonts/msdf/. Both are committed, so only someone
 * who changes the font, the weights or the characters needs to run this.
 *
 * Needs msdf-atlas-gen (https://github.com/Chlumsky/msdf-atlas-gen): on a Mac,
 * `brew install msdf-atlas-gen`.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'astro/zod';
import { format, resolveConfig } from 'prettier';

const root = fileURLToPath(new URL('../', import.meta.url));
const font = path.join(root, 'src/assets/fonts/space-grotesk-latin.woff2');
const output = path.join(root, 'src/assets/fonts/msdf');

/**
 * Capitals, digits and punctuation: every title is set in capitals. Lettering with a
 * character outside its atlas keeps its HTML.
 */
const CAPITALS =
  '[0x20, 0x60], [0x7B, 0x7E], [0xC0, 0xD6], [0xD8, 0xDE], 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026';
/** Running text: the same with lower case and the rest of Latin-1. */
const LATIN =
  '[0x20, 0x7E], [0xA1, 0xAC], [0xAE, 0xFF], 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2122';
/**
 * The font weights that are drawn from an atlas, and the characters each holds: the
 * case-study headings (312), the home statement and archive (400), the case-study copy
 * (450) and the home hover titles (700).
 */
const WEIGHTS: readonly (readonly [weight: number, characters: string])[] = [
  [312, CAPITALS],
  [400, LATIN],
  [450, LATIN],
  [700, CAPITALS],
];
/** The variable font's weight axis, by the name the font file gives it. */
const WEIGHT_AXIS = 'Weight';
/** Atlas pixels per em. Titles are drawn several times larger; the distance field keeps them sharp. */
const SIZE = 48;
/**
 * The distance field reaches RANGE / 2 atlas pixels to either side of an outline. That
 * is how far a shader can grow, shrink or outline a letter: about a tenth of an em.
 */
const RANGE = 10;
/** The character whose stroke gives the weight's stem thickness: a capital I. */
const STEM_OF = 0x49;

const bounds = z.object({
  left: z.number(),
  bottom: z.number(),
  right: z.number(),
  top: z.number(),
});
const layoutSchema = z.object({
  atlas: z.object({ width: z.number(), height: z.number(), yOrigin: z.literal('bottom') }),
  metrics: z.object({ ascender: z.number(), descender: z.number() }),
  glyphs: z.array(
    z.object({
      unicode: z.number(),
      planeBounds: bounds.optional(),
      atlasBounds: bounds.optional(),
    }),
  ),
});

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/** Runs the generator for one weight, writing the picture in `format` and the layout. */
function bake(
  weight: number,
  characters: string,
  format: 'png' | 'bin',
  picture: string,
  layout: string,
) {
  execFileSync(
    'msdf-atlas-gen',
    [
      ['-varfont', `${font}?${WEIGHT_AXIS}=${weight}`],
      ['-chars', characters],
      // Three channels for sharp corners, and a plain distance in the fourth for soft effects.
      ['-type', 'mtsdf'],
      ['-size', String(SIZE)],
      ['-pxrange', String(RANGE)],
      ['-potr'],
      ['-format', format],
      ['-imageout', picture],
      ['-json', layout],
    ].flat(),
    { stdio: ['ignore', 'ignore', 'inherit'] },
  );
}

try {
  execFileSync('msdf-atlas-gen', ['-help'], { stdio: 'ignore' });
} catch {
  console.error('msdf-atlas-gen is not installed. On a Mac: brew install msdf-atlas-gen');
  process.exit(1);
}

const scratch = mkdtempSync(path.join(tmpdir(), 'font-atlas-'));
mkdirSync(output, { recursive: true });
try {
  for (const [weight, characters] of WEIGHTS) {
    const picture = path.join(scratch, `${weight}.png`);
    const layoutFile = path.join(scratch, `${weight}.json`);
    bake(weight, characters, 'png', picture, layoutFile);
    // The same atlas as plain bytes (RGBA, bottom row first), to measure the letters in.
    const bytesFile = path.join(scratch, `${weight}.bin`);
    bake(weight, characters, 'bin', bytesFile, layoutFile);
    const bytes = readFileSync(bytesFile);
    const layout = layoutSchema.parse(JSON.parse(readFileSync(layoutFile, 'utf8')));
    const { width, height } = layout.atlas;
    if (bytes.length !== width * height * 4) throw new Error('unexpected atlas bytes');
    /** The deepest point inside a character: its plain distance from the outline, in ems. */
    const deepest = (atlas: z.infer<typeof bounds>) => {
      let most = 0;
      for (let y = Math.floor(atlas.bottom); y <= Math.ceil(atlas.top); y++) {
        for (let x = Math.floor(atlas.left); x <= Math.ceil(atlas.right); x++) {
          most = Math.max(most, bytes[(y * width + x) * 4 + 3] ?? 0);
        }
      }
      return ((most / 255 - 0.5) * RANGE) / SIZE;
    };
    let stem = 0;
    let depth = 0;
    const glyphs: Record<string, number[]> = {};
    for (const { unicode, planeBounds: plane, atlasBounds: atlas } of layout.glyphs) {
      if (!plane || !atlas) continue; // A space: nothing to draw.
      depth = Math.max(depth, deepest(atlas));
      if (unicode === STEM_OF) stem = deepest(atlas);
      glyphs[String(unicode)] = [
        // The box around the character, in ems from its origin on the baseline, y down.
        round(plane.left, 5),
        round(-plane.top, 5),
        round(plane.right, 5),
        round(-plane.bottom, 5),
        // The same box in the picture, in pixels from its top-left corner.
        atlas.left,
        height - atlas.top,
        atlas.right,
        height - atlas.bottom,
      ];
    }
    const data = {
      weight,
      width,
      height,
      size: SIZE,
      range: RANGE,
      ascender: layout.metrics.ascender,
      descender: -layout.metrics.descender,
      stem: round(stem, 4),
      depth: round(depth, 4),
      glyphs,
    };
    const name = `space-grotesk-${weight}`;
    const json = path.join(output, `${name}.json`);
    // Formatted as the project's other files are, so that the format check passes.
    const style = await resolveConfig(json);
    writeFileSync(json, await format(JSON.stringify(data), { ...style, filepath: json }));
    copyFileSync(picture, path.join(output, `${name}.png`));
    console.log(`${name}: ${Object.keys(glyphs).length} characters in ${width} × ${height} px`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
