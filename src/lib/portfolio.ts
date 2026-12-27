import { getCollection, type CollectionEntry } from 'astro:content';
import { home } from '../data';
import { headingRows } from './phone-heading';

export type Project = CollectionEntry<'projects'>;
export type Panel = Project['data']['panels'][number];

const isOff = (project: Project) => home.off?.includes(project.id) ?? false;

const inOrder = async () =>
  (await getCollection('projects')).sort((a, b) => a.data.order - b.data.order);

/**
 * The site's case studies in their reading order (`order` in each project file), without
 * those that are switched off (`off` in home.json).
 */
export async function projectsInOrder() {
  return (await inOrder()).filter((project) => !isOff(project));
}

/**
 * The pages to make, each with its neighbours on the site. One that is switched off has a
 * page on the development server only, where the editor works on it.
 */
export async function projectPages() {
  const all = await inOrder();
  return all
    .map((project, index) => ({
      project,
      previous: all.slice(0, index).findLast((other) => !isOff(other)),
      next: all.slice(index + 1).find((other) => !isOff(other)),
    }))
    .filter(({ project }) => import.meta.env.DEV || !isOff(project));
}

/** Projects that `links` point to but that do not exist, e.g. after renaming a project file. */
export function unknownProjects(links: readonly { project: string }[], slugs: Iterable<string>) {
  const known = new Set(slugs);
  return [...new Set(links.map((link) => link.project))].filter((slug) => !known.has(slug));
}

/** A case study's heading, line by line: its title, broken where the project says. */
export function headingLines(project: Project): string[] {
  return project.data.titleBreaks ?? [project.data.title];
}

/**
 * What a link to a case study carries for the wash between pages (src/webgl/scenes/wash),
 * which brings that page's heading with it: its lines, and how much room it needs on a
 * phone (see phone-heading.ts).
 */
export function washOf(project: Project) {
  return {
    'data-wash': headingLines(project).join('\n'),
    'data-wash-rows': headingRows(project.data),
  };
}

/** The footer link to a case study. */
export function projectLink(project: Project) {
  return {
    href: `/${project.id}/`,
    title: project.data.title,
    wash: washOf(project),
  };
}
