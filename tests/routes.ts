import { readdirSync, readFileSync } from 'node:fs';

const projectDirectory = new URL('../src/content/projects/', import.meta.url);

/** The projects that are switched off: they have no page. The editor changes it at any time. */
const { off = [] } = JSON.parse(
  readFileSync(new URL('../src/data/home.json', import.meta.url), 'utf8'),
) as { off?: string[] };

/** Case-study slugs, taken from the content collection's file names. */
export const projectSlugs = readdirSync(projectDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -'.json'.length))
  .filter((slug) => !off.includes(slug))
  .sort();

/** What browser tests read of a case study's file: the editor changes it at any time. */
interface ProjectFile {
  title: string;
  order: number;
  awards?: string[];
  panels: { type: string; src?: string; radius?: number; frame: number[] }[];
}
export const projectFile = (slug: string) =>
  JSON.parse(readFileSync(new URL(`${slug}.json`, projectDirectory), 'utf8')) as ProjectFile;

/** The case studies in reading order. */
export const slugsInOrder = projectSlugs.toSorted(
  (a, b) => projectFile(a).order - projectFile(b).order,
);

/** The side works, by their files: the page is there once it has one, and the editor fills it. */
export const sideWorks = (
  JSON.parse(readFileSync(new URL('../src/data/works.json', import.meta.url), 'utf8')) as {
    works: { src: string; title: string; text?: string }[];
  }
).works;

/** Every page the site builds, excluding the numbered Readymag redirects. */
export const pageRoutes = [
  '/',
  '/intro/',
  '/home/',
  ...projectSlugs.map((slug) => `/${slug}/`),
  ...(sideWorks.length > 0 ? ['/side-works/'] : []),
  '/contact/',
];

/** The menu's link beside "Contact": the editor names it, points it and switches it off. */
export function menuLink(): { label: string; shown: boolean; toWork: boolean } {
  const file = new URL('../src/data/identity.json', import.meta.url);
  const { work } = JSON.parse(readFileSync(file, 'utf8')) as {
    work: { label: string; hidden?: boolean; page?: string };
  };
  return {
    label: work.label,
    shown: !work.hidden,
    toWork: work.page === undefined || !pageRoutes.includes(`/${work.page}/`),
  };
}

/** A file-system friendly name for a route, e.g. `/home/` → `home`. */
export function routeName(route: string) {
  return route.replaceAll('/', '') || 'index';
}

/** The site's background, by layout: the editor changes it at any time. */
export function backgrounds(): { desktop: string; phone: string } {
  const file = new URL('../src/data/colours.json', import.meta.url);
  const held = JSON.parse(readFileSync(file, 'utf8')) as { paper: string; phonePaper?: string };
  return { desktop: held.paper, phone: held.phonePaper ?? held.paper };
}
