import { getCollection, type CollectionEntry } from 'astro:content';

export type Project = CollectionEntry<'projects'>;
export type Panel = Project['data']['panels'][number];

export async function projectsInOrder() {
  return (await getCollection('projects')).sort((a, b) => a.data.order - b.data.order);
}

// The original art direction uses a 1024-unit composition within a 1034-unit page.
// Container units keep the desktop collages proportional at any window size.
export function frameStyle([x, y, width, height]: readonly number[]) {
  return {
    '--x': `${x / 10.24}%`,
    '--y': `${y / 10.24}cqw`,
    '--width': `${width / 10.24}%`,
    '--aspect': String(width / height),
  };
}

export function phoneFrameStyle([x, y, width, height]: readonly number[]) {
  return {
    '--phone-x': `${x / 3.2}%`,
    '--phone-y': `${y / 3.2}cqw`,
    '--phone-width': `${width / 3.2}%`,
    '--phone-height': `${height / 3.2}cqw`,
  };
}
