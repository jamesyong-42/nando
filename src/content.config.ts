import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { project } from './lib/schema';

/** Case studies, one JSON file per project. The file name is the URL slug. */
const projects = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/projects' }),
  schema: project,
});

export const collections = { projects };
