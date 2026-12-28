/**
 * Validated site data. Import from here, not from the JSON files: an invalid edit
 * fails the build with a readable message instead of rendering a broken page.
 */
import { z } from 'astro/zod';
import * as schema from '../lib/schema';
import coloursJson from './colours.json';
import contactJson from './contact.json';
import effectsJson from './effects.json';
import homeJson from './home.json';
import identityJson from './identity.json';
import imagesJson from './images.json';
import worksJson from './works.json';

function load<T extends z.ZodType>(file: string, data: unknown, shape: T): z.infer<T> {
  const result = shape.safeParse(data);
  if (!result.success) {
    throw new Error(`src/data/${file} is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export const home = load('home.json', homeJson, schema.home);
export const identity = load('identity.json', identityJson, schema.identity);
export const contact = load('contact.json', contactJson, schema.contact);
export const works = load('works.json', worksJson, schema.works);
export const images = load('images.json', imagesJson, schema.images);
export const effects = load('effects.json', effectsJson, schema.effects);
export const colours = load('colours.json', coloursJson, schema.colours);

export type FeaturedCard = (typeof home.featured)[number];
export type ArchiveRow = (typeof home.archive)[number];
export type Work = (typeof works.works)[number];
export type ImageInfo = (typeof images)[string];
