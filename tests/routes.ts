import { readdirSync, readFileSync } from 'node:fs';

const projectDirectory = new URL('../src/content/projects/', import.meta.url);

/** Case-study slugs, taken from the content collection's file names. */
export const projectSlugs = readdirSync(projectDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -'.json'.length))
  .sort();

/** What browser tests read of a case study's file: the editor changes it at any time. */
interface ProjectFile {
  order: number;
  panels: { type: string; src?: string; radius?: number; frame: number[] }[];
}
export const projectFile = (slug: string) =>
  JSON.parse(readFileSync(new URL(`${slug}.json`, projectDirectory), 'utf8')) as ProjectFile;

/** The case studies in reading order. */
export const slugsInOrder = projectSlugs.toSorted(
  (a, b) => projectFile(a).order - projectFile(b).order,
);

/** Every page the site builds, excluding the numbered Readymag redirects. */
export const pageRoutes = [
  '/',
  '/intro/',
  '/home/',
  ...projectSlugs.map((slug) => `/${slug}/`),
  '/contact/',
];

/** A file-system friendly name for a route, e.g. `/home/` → `home`. */
export function routeName(route: string) {
  return route.replaceAll('/', '') || 'index';
}
