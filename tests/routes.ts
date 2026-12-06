import { readdirSync } from 'node:fs';

const projectDirectory = new URL('../src/content/projects/', import.meta.url);

/** Case-study slugs, taken from the content collection's file names. */
export const projectSlugs = readdirSync(projectDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -'.json'.length))
  .sort();

/** Every page the site builds, excluding the numbered Readymag redirects. */
export const pageRoutes = [
  '/',
  '/intro/',
  '/home/',
  ...projectSlugs.map((slug) => `/${slug}/`),
  '/contact/',
  '/playground/',
];

/** A file-system friendly name for a route, e.g. `/home/` → `home`. */
export function routeName(route: string) {
  return route.replaceAll('/', '') || 'index';
}
