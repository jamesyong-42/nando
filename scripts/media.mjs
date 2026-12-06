import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const problems = [];
const used = new Set();
const archived = new Set();
const media = 'public/media';
const sourceDir = 'media-sources';
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const exists = (file) => existsSync(path.join(root, file));
const tableText = (value) => value.replaceAll('|', '\\|');
function runtime(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const whole = Math.round(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}

function filesIn(directory) {
  if (!exists(directory)) return [];
  return readdirSync(path.join(root, directory), { withFileTypes: true })
    .flatMap((entry) => {
      const name = path.posix.join(directory, entry.name);
      if (entry.isDirectory()) return filesIn(name);
      return entry.isFile() && !entry.name.startsWith('.') ? [name] : [];
    })
    .sort();
}

function reference(file, origin, collection) {
  const absolute = path.resolve(root, file);
  if (!absolute.startsWith(root) || !existsSync(absolute) || !statSync(absolute).isFile()) {
    problems.push(`${origin} refers to a missing file: ${file}`);
  }
  collection.add(file);
}

function webReferences(value, origin) {
  if (typeof value === 'string' && value.startsWith('/media/')) {
    reference('public' + value, origin, used);
  } else if (Array.isArray(value)) {
    value.forEach((item) => webReferences(item, origin));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => webReferences(item, origin));
  }
}

const projects = filesIn('src/content/projects')
  .filter((f) => f.endsWith('.json'))
  .map((file) => ({
    ...read(file),
    slug: path.basename(file, '.json'),
    file,
  }))
  .sort((a, b) => a.order - b.order);
const films = [];
for (const project of projects) {
  for (const panel of project.panels) {
    if (panel.type !== 'film') {
      webReferences(panel, project.file);
      continue;
    }
    const file = panel.src && 'public' + panel.src;
    const local = file && exists(file) ? file : undefined;
    if (file && !panel.src.startsWith(`/media/projects/${project.slug}/videos/films/`)) {
      problems.push(`${panel.label} is outside its project film folder`);
    }
    if (local) reference(local, project.file, used);
    if (panel.sourceUrl && !local) problems.push(`Missing downloaded film: ${file}`);
    webReferences(panel.poster, project.file);
    films.push({ ...panel, project, local });
  }
}
for (const file of [
  'src/data/home.json',
  'src/data/identity.json',
  'src/data/playground.json',
  'src/data/contact.json',
]) {
  webReferences(read(file), file);
}

// Validate renditions against the artwork that actually uses them.
for (const [image, details] of Object.entries(read('src/data/images.json'))) {
  if (!used.has('public' + image))
    problems.push(`Unreferenced image in src/data/images.json: ${image}`);
  if (details.small) webReferences(details.small, image);
}

const sources = read(`${sourceDir}/index.json`);
for (const item of sources.retired ?? []) reference(item.file, 'Retired media', archived);
for (const clip of sources.clips ?? []) {
  if (!used.has('public' + clip.web))
    problems.push(`Clip source has no matching site video: ${clip.web}`);
  reference(
    clip.file,
    'Clip source index',
    clip.file.startsWith(sourceDir + '/') ? archived : used,
  );
}
for (const image of sources.images) {
  reference(image.file, 'Image source index', archived);
  if (!used.has('public' + image.web))
    problems.push(`Image source has no matching site artwork: ${image.web}`);
}
for (const sequence of sources.sequences) {
  if (!used.has('public' + sequence.web))
    problems.push(`Sequence has no matching site video: ${sequence.web}`);
  for (let i = sequence.first; i <= sequence.last; i++) {
    const name = sequence.pattern.replace(/%0(\d+)d/, (_, n) => String(i).padStart(Number(n), '0'));
    reference(path.posix.join(sequence.folder, name), sequence.web, archived);
  }
}

const web = filesIn(media);
const sourceFiles = filesIn(sourceDir).filter((f) => !f.endsWith('.json'));
for (const file of web) if (!used.has(file)) problems.push(`Unreferenced site media: ${file}`);
for (const file of sourceFiles) if (!archived.has(file)) problems.push(`Unindexed source: ${file}`);

const videoInfo = new Map();
for (const file of web.filter((f) => f.endsWith('.mp4'))) {
  try {
    const info = JSON.parse(
      execFileSync(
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
      ),
    );
    const video = info.streams.find((s) => s.codec_type === 'video');
    const duration = Math.round(Number(info.format.duration));
    if (!video?.width || !video.height || !(duration > 0))
      throw new Error('Missing video track or duration');
    videoInfo.set(file, `${video.width} × ${video.height}, ${runtime(duration)}`);
  } catch (error) {
    if (error.code === 'ENOENT')
      throw new Error(
        'Install FFmpeg to use the media library commands. They use ffprobe to inspect video files.',
      );
    problems.push(`Unreadable video: ${file}`);
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}

const missingFilms = films.filter((f) => !f.local);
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
const groups = [
  ...projects.map((p) => [p.title, 'projects/' + p.slug]),
  ['Intro', 'site/intro'],
  ['Portfolio identity', 'site/identity'],
  ['Contact', 'site/contact'],
  ['Playground', 'site/playground'],
];
for (const [title, folder] of groups) {
  const base = media + '/' + folder;
  const count = (prefix) => web.filter((f) => f.startsWith(base + '/' + prefix + '/')).length;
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
  lines.push(
    `| ${tableText(film.project.title)} | [${tableText(film.label)}](https://vimeo.com/${film.vimeo}) | ${local ? `[MP4](${local})` : 'Vimeo embed'} | ${videoInfo.get(local) ?? '—'} | ${source} |`,
  );
}
const request = ['# Original films for Nando’s portfolio', ''];
if (missingFilms.length) {
  request.push(
    'Nando, could you send the original files for these ' +
      missingFilms.length +
      ' films? The links identify the exact cuts used on your portfolio.',
    '',
  );
  for (const project of projects) {
    const pending = missingFilms.filter((f) => f.project === project);
    if (!pending.length) continue;
    request.push('## ' + project.title, '');
    for (const film of pending)
      request.push(
        `- [${film.label}](https://vimeo.com/${film.vimeo}) · ${runtime(film.duration)}`,
      );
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
  for (const film of missingFilms)
    lines.push(
      `| ${film.vimeo} | ${film.src ? '\`public' + film.src + '\`' : 'Set src in the project file'} |`,
    );
} else request.push('Every full film has a local copy.');
request.push('');
lines.push(
  '',
  '## Source files',
  '',
  'The [source index](media-sources/index.json) matches each archived image to its web rendition and published source. The [BMW frame sequence](media-sources/projects/bmwf06/frames/) contains 300 individually editable JPEGs in playback order.',
  '',
);
for (const item of sources.retired ?? [])
  lines.push(`- [${item.label}](${item.file}) · Retired from the published portfolio`);
lines.push(
  '',
  'Run `npm run media:catalog` after changing files or content to refresh this catalog. Run `npm run media:check` to check references, video files, archived sources and catalog consistency.',
  '',
);
for (const [name, content] of [
  ['MEDIA.md', lines],
  ['FILMS-TO-REQUEST.md', request],
]) {
  const output = content.join('\n');
  const target = path.join(root, name);
  if (process.argv.includes('--write')) writeFileSync(target, output);
  else if (!existsSync(target) || readFileSync(target, 'utf8') !== output) {
    console.error(`${name} is out of date. Run npm run media:catalog.`);
    process.exit(1);
  }
}
console.log(
  `${web.length} site assets, ${videoInfo.size} local videos, ${localFilms}/${films.length} full films, ${sourceFiles.length} archived source files.`,
);
