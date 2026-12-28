/**
 * Media library audit and catalog. Runs directly with Node's TypeScript support.
 *
 *   pnpm media:check     check references, video files, archived sources and that the
 *                        catalog files are current (exit code 1 on any problem)
 *   pnpm media:catalog   regenerate MEDIA.md and FILMS-TO-REQUEST.md
 *
 * Video dimensions and runtimes come from ffprobe (FFmpeg). Videos are stored in Git
 * LFS, so run `git lfs pull` first in a fresh clone.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'astro/zod';
import {
  images as imagesSchema,
  project as projectSchema,
  works as worksSchema,
} from '../src/lib/schema.ts';
import { HAND } from '../src/lib/wash-lead.ts';
import { isVideo, SIDE_WORKS } from '../src/lib/works.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const media = 'public/media';
const sourceDir = 'media-sources';
const problems: string[] = [];
/** Files the site references (paths relative to the project root). */
const used = new Set<string>();
/** Files the source archive accounts for. */
const archived = new Set<string>();

const sourceIndexSchema = z.object({
  images: z.array(z.object({ web: z.string(), file: z.string() })),
  sequences: z.array(
    z.object({
      web: z.string(),
      folder: z.string(),
      pattern: z.string(),
      first: z.number().int(),
      last: z.number().int(),
    }),
  ),
  clips: z.array(z.object({ web: z.string(), file: z.string() })).optional(),
  retired: z.array(z.object({ label: z.string(), file: z.string() })).optional(),
});

const ffprobeSchema = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
  ),
  format: z.object({ duration: z.string().optional() }),
});

const read = (file: string): unknown => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const exists = (file: string) => existsSync(path.join(root, file));
const tableText = (value: string) => value.replaceAll('|', '\\|');

function runtime(seconds: number | undefined) {
  if (seconds === undefined || !Number.isFinite(seconds)) return '—';
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function filesIn(directory: string): string[] {
  if (!exists(directory)) return [];
  return readdirSync(path.join(root, directory), { withFileTypes: true })
    .flatMap((entry) => {
      const name = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) return filesIn(name);
      return entry.isFile() && !entry.name.startsWith('.') ? [name] : [];
    })
    .sort();
}

function reference(file: string, origin: string, collection: Set<string>) {
  const absolute = path.resolve(root, file);
  if (!absolute.startsWith(root) || !existsSync(absolute) || !statSync(absolute).isFile()) {
    problems.push(`${origin} refers to a missing file: ${file}`);
  }
  collection.add(file);
}

/** Records every `/media/...` string anywhere inside `value` as a site reference. */
function webReferences(value: unknown, origin: string) {
  if (typeof value === 'string' && value.startsWith('/media/')) {
    reference('public' + value, origin, used);
  } else if (Array.isArray(value)) {
    for (const item of value) webReferences(item, origin);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) webReferences(item, origin);
  }
}

const projects = filesIn('src/content/projects')
  .filter((file) => file.endsWith('.json'))
  .map((file) => ({
    ...projectSchema.parse(read(file)),
    slug: path.basename(file, '.json'),
    file,
  }))
  .sort((a, b) => a.order - b.order);
type Project = (typeof projects)[number];
type FilmPanel = Extract<Project['panels'][number], { type: 'film' }>;

const films: (FilmPanel & { project: Project; local: string | undefined })[] = [];
for (const project of projects) {
  for (const panel of project.panels) {
    if (panel.type !== 'film') {
      webReferences(panel, project.file);
      continue;
    }
    const file = panel.src ? 'public' + panel.src : undefined;
    const local = file && exists(file) ? file : undefined;
    if (panel.src && !panel.src.startsWith(`/media/projects/${project.slug}/videos/films/`)) {
      problems.push(`${panel.label} is outside its project film folder`);
    }
    if (local) reference(local, project.file, used);
    if (panel.sourceUrl && !local) problems.push(`Missing downloaded film: ${String(file)}`);
    webReferences(panel.poster, project.file);
    films.push({ ...panel, project, local });
  }
}
for (const name of ['home', 'identity', 'contact', 'works']) {
  const file = `src/data/${name}.json`;
  webReferences(read(file), file);
}
webReferences(HAND.src, 'src/lib/wash-lead.ts');

// Validate renditions against the artwork that actually uses them.
for (const [image, details] of Object.entries(imagesSchema.parse(read('src/data/images.json')))) {
  if (!used.has('public' + image)) {
    problems.push(`Unreferenced image in src/data/images.json: ${image}`);
  }
  if (details.small) webReferences(details.small, image);
}

const sources = sourceIndexSchema.parse(read(`${sourceDir}/index.json`));
for (const item of sources.retired ?? []) reference(item.file, 'Retired media', archived);
for (const clip of sources.clips ?? []) {
  if (!used.has('public' + clip.web)) {
    problems.push(`Clip source has no matching site video: ${clip.web}`);
  }
  reference(
    clip.file,
    'Clip source index',
    clip.file.startsWith(sourceDir + '/') ? archived : used,
  );
}
for (const image of sources.images) {
  reference(image.file, 'Image source index', archived);
  if (!used.has('public' + image.web)) {
    problems.push(`Image source has no matching site artwork: ${image.web}`);
  }
}
for (const sequence of sources.sequences) {
  if (!used.has('public' + sequence.web)) {
    problems.push(`Sequence has no matching site video: ${sequence.web}`);
  }
  for (let i = sequence.first; i <= sequence.last; i++) {
    const name = sequence.pattern.replace(/%0(\d+)d/, (_, digits: string) =>
      String(i).padStart(Number(digits), '0'),
    );
    reference(path.posix.join(sequence.folder, name), sequence.web, archived);
  }
}

const web = filesIn(media);
const sourceFiles = filesIn(sourceDir).filter((file) => !file.endsWith('.json'));
for (const file of web) if (!used.has(file)) problems.push(`Unreferenced site media: ${file}`);
for (const file of sourceFiles) if (!archived.has(file)) problems.push(`Unindexed source: ${file}`);

const videoInfo = new Map<string, string>();
for (const file of web.filter((name) => name.endsWith('.mp4'))) {
  try {
    const output = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,width,height:format=duration',
        '-of',
        'json',
        path.join(root, file),
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const info = ffprobeSchema.parse(JSON.parse(output));
    const video = info.streams.find((stream) => stream.codec_type === 'video');
    const duration = Math.round(Number(info.format.duration));
    if (!video?.width || !video.height || !(duration > 0)) {
      throw new Error('Missing video track or duration');
    }
    videoInfo.set(file, `${video.width} × ${video.height}, ${runtime(duration)}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        'Install FFmpeg to use the media library commands. They use ffprobe to inspect video files.',
        { cause: error },
      );
    }
    problems.push(`Unreadable video: ${file}`);
  }
}
// A picture with see-through parts is a cut-out, and has to be marked as one: a panel
// that shows it is then left to the page, where otherwise a canvas would redraw it as
// an opaque card (src/lib/cards.ts).
const cutouts = imagesSchema.parse(read('src/data/images.json'));
/** Whether the file says it has an alpha channel at all: WebP (VP8X flags) and PNG (colour type). */
function mayBeSeeThrough(file: string): boolean {
  const head = readFileSync(path.join(root, file)).subarray(0, 32);
  if (file.endsWith('.webp')) {
    return head.subarray(12, 16).toString('latin1') === 'VP8X' && ((head[20] ?? 0) & 0x10) !== 0;
  }
  return file.endsWith('.png') && [4, 6].includes(head[25] ?? 0);
}
/** How opaque a picture is on average, 0…255, read by FFmpeg. */
function opacity(file: string): number {
  const output = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-i',
      path.join(root, file),
      '-vf',
      'alphaextract,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-',
      '-frames:v',
      '1',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  const average = /YAVG=([\d.]+)/.exec(output)?.[1];
  if (average === undefined) throw new Error('No alpha channel read');
  return Number(average);
}
const pictures = new Set([
  ...projects.flatMap((project) =>
    project.panels.flatMap((panel) => (panel.type === 'image' ? [panel.src] : [])),
  ),
  ...worksSchema
    .parse(read('src/data/works.json'))
    .works.flatMap(({ src }) => (isVideo(src) ? [] : [src])),
]);
for (const src of pictures) {
  const file = 'public' + src;
  if (!exists(file)) continue;
  let seeThrough: boolean;
  try {
    // As much as a five-hundredth of it clear: a stray pixel or a soft edge alone does
    // not make a cut-out.
    seeThrough = mayBeSeeThrough(file) && opacity(file) < 254.5;
  } catch {
    problems.push(`Unreadable picture: ${file}`);
    continue;
  }
  const marked = cutouts[src]?.cutout === true;
  if (seeThrough && !marked) {
    problems.push(`${src} has see-through parts: mark it "cutout": true in src/data/images.json`);
  } else if (marked && !seeThrough) {
    problems.push(`${src} is marked as a cut-out in src/data/images.json, but is opaque`);
  }
}

// A clip that is not marked silent (`"muted": false`) is given a player's controls, and
// its sound when the visitor asks for it (src/scripts/player.ts): there has to be some.
/** How loud a video gets, in dB; nothing for a file without a sound track. */
function loudest(file: string): number {
  const { stderr } = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-i',
      path.join(root, file),
      '-vn',
      '-af',
      'volumedetect',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8' },
  );
  const volume = /max_volume: (-?[\d.]+) dB/.exec(stderr)?.[1];
  return volume === undefined ? Number.NEGATIVE_INFINITY : Number(volume);
}
/** Under this a sound track is an empty one: digital silence is at −91 dB. */
const AUDIBLE = -60;
for (const project of projects) {
  for (const panel of project.panels) {
    if (panel.type !== 'clip' || panel.muted || !exists('public' + panel.src)) continue;
    if (loudest('public' + panel.src) < AUDIBLE) {
      problems.push(`${panel.src} has no sound: mark the clip silent ("muted": true)`);
    }
  }
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const missingFilms = films.filter((film) => !film.local);
const localFilms = films.length - missingFilms.length;
const lines = [
  '# Portfolio media library',
  '',
  `${projects.length} case studies · ${web.length} site files · ${localFilms} of ${films.length} full films on disk`,
  '',
  'Image and poster counts include responsive renditions. Each case study and its homepage previews reference the same library. The source archive preserves the published image files and individual sequence frames for editing.',
  '',
  '[Films to request from Nando](FILMS-TO-REQUEST.md)',
  '',
  '| Project folder | Images and animations | Posters | Clips, previews and sequences | Full films | Source archive |',
  '| --- | ---: | ---: | ---: | ---: | --- |',
];
const groups: [title: string, folder: string][] = [
  ...projects.map((project): [string, string] => [project.title, 'projects/' + project.slug]),
  ['Intro', 'site/intro'],
  ['Portfolio identity', 'site/identity'],
  ['Contact', 'site/contact'],
  // (There is no such folder before the first of them.)
  ...(exists(`${media}/projects/${SIDE_WORKS}`)
    ? [['Side works', `projects/${SIDE_WORKS}`] satisfies [string, string]]
    : []),
];
for (const [title, folder] of groups) {
  const base = media + '/' + folder;
  const count = (prefix: string) =>
    web.filter((file) => file.startsWith(base + '/' + prefix + '/')).length;
  const archive = sourceDir + '/' + folder;
  const source = exists(archive) ? `[Sources](${archive}/)` : 'Stored with site files';
  lines.push(
    `| [${tableText(title)}](${base}/) | ${count('images') + count('animations')} | ${count('posters')} | ${count('videos') - count('videos/films')} | ${count('videos/films')} | ${source} |`,
  );
}
lines.push(
  '',
  '## Full films',
  '',
  'Each Vimeo link identifies the original portfolio film. The file column opens the local MP4 when one is available. The source column identifies where the file was obtained.',
  '',
  '| Project | Film on Vimeo | Local file | Dimensions and length | File source |',
  '| --- | --- | --- | --- | --- |',
);
/** A film's name, linked to it on Vimeo if it is there. */
function filmLink(film: (typeof films)[number]) {
  const name = tableText(film.label);
  return film.vimeo ? `[${name}](https://vimeo.com/${film.vimeo})` : name;
}
for (const film of films) {
  const local = film.local;
  const fromVimeo = film.sourceUrl === `https://vimeo.com/${film.vimeo}`;
  const source = fromVimeo
    ? 'Vimeo download'
    : film.sourceUrl
      ? `[Publisher file](${film.sourceUrl})`
      : local
        ? 'Local file'
        : '—';
  const details = (local && videoInfo.get(local)) ?? '—';
  lines.push(
    `| ${tableText(film.project.title)} | ${filmLink(film)} | ${local ? `[MP4](${local})` : film.vimeo ? 'Vimeo embed' : 'Missing'} | ${details} | ${source} |`,
  );
}
const request = ['# Original films for Nando’s portfolio', ''];
if (missingFilms.length) {
  request.push(
    `Nando, could you send the original files for these ${missingFilms.length} films? The links identify the exact cuts used on your portfolio.`,
    '',
  );
  for (const project of projects) {
    const pending = missingFilms.filter((film) => film.project === project);
    if (!pending.length) continue;
    request.push('## ' + project.title, '');
    for (const film of pending) {
      request.push(
        `- ${film.vimeo ? `[${film.label}](https://vimeo.com/${film.vimeo})` : film.label} · ${runtime(film.duration)}`,
      );
    }
    request.push('');
  }
  lines.push(
    '',
    '## Filing the originals',
    '',
    'Save each browser-ready MP4 under its reserved path. Create the folder if needed. The next build picks it up automatically.',
    '',
    '| Vimeo ID | Local path |',
    '| --- | --- |',
  );
  for (const film of missingFilms) {
    const reserved = film.src ? '`public' + film.src + '`' : 'Set src in the project file';
    lines.push(`| ${film.vimeo ?? '—'} | ${reserved} |`);
  }
} else request.push('Every full film has a local copy.');
request.push('');
lines.push(
  '',
  '## Source files',
  '',
  'The [source index](media-sources/index.json) matches each archived image to its web rendition and published source. The [BMW frame sequence](media-sources/projects/bmwf06/frames/) contains 300 individually editable JPEGs in playback order.',
  '',
);
for (const item of sources.retired ?? []) {
  lines.push(`- [${item.label}](${item.file}) · Retired from the published portfolio`);
}
lines.push(
  '',
  'Run `pnpm media:catalog` after changing files or content to refresh this catalog. Run `pnpm media:check` to check references, video files, archived sources and catalog consistency.',
  '',
);
for (const [name, content] of [
  ['MEDIA.md', lines],
  ['FILMS-TO-REQUEST.md', request],
] as const) {
  const output = content.join('\n');
  const target = path.join(root, name);
  if (process.argv.includes('--write')) writeFileSync(target, output);
  else if (!existsSync(target) || readFileSync(target, 'utf8') !== output) {
    console.error(`${name} is out of date. Run pnpm media:catalog.`);
    process.exit(1);
  }
}
console.log(
  `${web.length} site assets, ${videoInfo.size} local videos, ${localFilms}/${films.length} full films, ${sourceFiles.length} archived source files.`,
);
