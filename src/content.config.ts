import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const rectangle = z.tuple([z.number(), z.number(), z.number().positive(), z.number().positive()]);
const localFile = z.string().startsWith('/media/');
const position = z.object({
  frame: rectangle,
  layer: z.number(),
  phoneOrder: z.number().int().positive().optional(),
  phoneOnly: z.boolean().optional(),
  desktopOnly: z.boolean().optional(),
  phoneAspect: z.number().positive().optional(),
  phoneFrame: rectangle.optional(),
  phoneAngle: z.number().optional(),
  phoneLayer: z.number().optional(),
  motion: z
    .object({
      x: z.number().optional(),
      y: z.number().optional(),
      scale: z.number().optional(),
      rotate: z.number().optional(),
      speed: z.number().optional(),
      offset: z.number().optional(),
    })
    .optional(),
});

const panel = z.discriminatedUnion('type', [
  position.extend({
    type: z.literal('copy'),
    paragraphs: z.array(z.string()),
    phoneParagraphs: z.array(z.string()).optional(),
    size: z.number().optional(),
    pullquote: z.boolean().optional(),
    leading: z.number().optional(),
    align: z.enum(['left', 'center', 'right']).optional(),
  }),
  position.extend({
    type: z.literal('image'),
    src: localFile,
    alt: z.string(),
    phoneSrc: localFile.optional(),
    crop: rectangle.optional(),
    phoneCrop: rectangle.optional(),
  }),
  position.extend({
    type: z.literal('film'),
    vimeo: z.string().regex(/^\d+$/),
    label: z.string(),
    poster: localFile.optional(),
    src: localFile.optional(),
    sourceUrl: z.url().optional(),
    duration: z.number().positive().optional(),
    autoplay: z.boolean().default(false),
    loop: z.boolean().default(false),
  }),
  position.extend({
    type: z.literal('clip'),
    src: localFile,
    label: z.string(),
    poster: localFile.optional(),
    phoneSrc: localFile.optional(),
    phonePoster: localFile.optional(),
    loop: z.boolean(),
    autoplay: z.boolean(),
    muted: z.boolean(),
  }),
  position.extend({
    type: z.literal('slides'),
    images: z.array(localFile).min(1),
    label: z.string(),
    interval: z.number().positive(),
  }),
  position.extend({
    type: z.literal('sequence'),
    src: localFile,
    poster: localFile,
    label: z.string(),
    frames: z.number().int().positive(),
  }),
]);

const projects = defineCollection({
  loader: glob({ pattern: '*.json', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    order: z.number().int(),
    height: z.number().positive(),
    client: z.string(),
    category: z.string(),
    credits: z.array(z.string()),
    draggableCategory: z.boolean().optional(),
    phoneLayout: z
      .object({
        height: z.number().positive(),
        heading: z
          .object({
            frame: rectangle,
            title: z.string(),
            client: z.string(),
            category: z.string(),
            credits: z.array(z.string()),
          })
          .optional(),
      })
      .optional(),
    titleBreaks: z.array(z.string()).optional(),
    awards: z.array(z.string()).optional(),
    rules: z.array(z.number()).optional(),
    panels: z.array(panel),
  }),
});

export const collections = { projects };
