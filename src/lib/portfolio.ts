import { getCollection, type CollectionEntry } from 'astro:content';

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

/** The footer link to a case study. */
export function projectLink(project: Project) {
  return { href: `/${project.id}/`, title: project.data.title };
}
