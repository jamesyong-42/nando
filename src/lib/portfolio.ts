import { getCollection, type CollectionEntry } from 'astro:content';
import { headingRows } from './phone-heading';

export type Project = CollectionEntry<'projects'>;
export type Panel = Project['data']['panels'][number];

/** Case studies in their reading order (`order` in each project file). */
export async function projectsInOrder() {
  return (await getCollection('projects')).sort((a, b) => a.data.order - b.data.order);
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
