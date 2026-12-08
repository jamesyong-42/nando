/**
 * Performance budget for the production build. Run after `pnpm build`:
 *
 *   pnpm check:bundle
 *
 * - Each page's eager JavaScript (its module scripts and everything they import
 *   statically) stays under EAGER_BUDGET, gzipped.
 * - three.js is never eager: it may only arrive through a scene's dynamic import.
 * - The lazily loaded three.js chunk stays under THREE_BUDGET, gzipped.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const EAGER_BUDGET = 24 * 1024;
const THREE_BUDGET = 240 * 1024;

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
// Static `import … from "x"`, `import "x"` and `export … from "x"`; not `import("x")`.
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w$*{}\s,]+?\s*from\s*)?["']([^"']+\.js)["']/g;

const gzipped = (content: string | Buffer) => gzipSync(content).length;
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const isThree = (file: string) =>
  path.basename(file).startsWith('three.') ||
  readFileSync(file, 'utf8').includes('Three.js Authors');

function pages(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (name === '_astro' || name === 'media') return [];
    if (statSync(file).isDirectory()) return pages(file);
    return name.endsWith('.html') ? [file] : [];
  });
}

/** A chunk and every chunk it imports statically. */
function staticGraph(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const [, specifier = ''] of readFileSync(entry, 'utf8').matchAll(STATIC_IMPORT)) {
    const target = specifier.startsWith('/')
      ? path.join(dist, specifier)
      : path.resolve(path.dirname(entry), specifier);
    staticGraph(target, seen);
  }
  return seen;
}

const problems: string[] = [];
const rows: [page: string, eager: number][] = [];
for (const page of pages(dist)) {
  const html = readFileSync(page, 'utf8');
  let eager = 0;
  const chunks = new Set<string>();
  for (const [, attributes = '', body = ''] of html.matchAll(SCRIPT)) {
    const src = /\bsrc="([^"]+)"/.exec(attributes)?.[1];
    if (src) staticGraph(path.join(dist, src), chunks);
    else if (body.trim()) {
      eager += gzipped(body);
      for (const [, specifier = ''] of body.matchAll(STATIC_IMPORT)) {
        if (specifier.startsWith('/')) staticGraph(path.join(dist, specifier), chunks);
      }
    }
  }
  for (const chunk of chunks) {
    eager += gzipped(readFileSync(chunk));
    if (isThree(chunk)) problems.push(`${path.relative(dist, page)} loads three.js eagerly`);
  }
  if (eager > EAGER_BUDGET) {
    problems.push(
      `${path.relative(dist, page)}: ${kb(eager)} of eager JS (budget ${kb(EAGER_BUDGET)})`,
    );
  }
  if (eager > 0) rows.push([path.relative(dist, path.dirname(page)) || '/', eager]);
}

const threeChunks = readdirSync(path.join(dist, '_astro'))
  .map((name) => path.join(dist, '_astro', name))
  .filter((file) => file.endsWith('.js') && isThree(file));
// Its chunk is named in astro.config.ts. If none is found, nothing below measures it.
if (threeChunks.length === 0)
  problems.push('No three.js chunk found: is it still named "three.…"?');
for (const chunk of threeChunks) {
  const size = gzipped(readFileSync(chunk));
  console.log(
    `three.js chunk ${path.basename(chunk)}: ${kb(size)} (lazy, budget ${kb(THREE_BUDGET)})`,
  );
  if (size > THREE_BUDGET)
    problems.push(`${path.basename(chunk)} is ${kb(size)} (budget ${kb(THREE_BUDGET)})`);
}

const largest = rows.toSorted((a, b) => b[1] - a[1]).slice(0, 3);
console.log(
  `Eager JS per page (gzip), largest: ${largest.map(([page, size]) => `${page} ${kb(size)}`).join(', ')}`,
);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${rows.length} pages within the ${kb(EAGER_BUDGET)} eager JS budget.`);
