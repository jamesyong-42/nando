import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { home, images } from '../../src/data';
import { project as projectSchema } from '../../src/lib/schema';

const directory = new URL('../../src/content/projects/', import.meta.url);
const files = readdirSync(directory).filter((name) => name.endsWith('.json'));
const projects = files.map((name) => ({
  slug: name.slice(0, -'.json'.length),
  data: projectSchema.parse(JSON.parse(readFileSync(new URL(name, directory), 'utf8'))),
}));

describe('case studies', () => {
  it.each(files)('%s matches the schema', (name) => {
    const json: unknown = JSON.parse(readFileSync(new URL(name, directory), 'utf8'));
    expect(projectSchema.safeParse(json).error).toBeUndefined();
  });

  it('have unique reading orders 1…n (they also define the numbered Readymag URLs)', () => {
    const orders = projects.map((project) => project.data.order).sort((a, b) => a - b);
    expect(orders).toEqual(orders.map((_, index) => index + 1));
  });

  it('have URL-safe file names', () => {
    for (const { slug } of projects) expect(slug).toMatch(/^[a-z0-9_-]+$/);
  });

  // A panel without a place on the phone canvas is not on it (`phone-unplaced`), so one
  // that only phones show would be nowhere.
  it('place every panel that only phones show on the phone canvas', () => {
    for (const { slug, data } of projects) {
      if (!data.phoneLayout) continue;
      const nowhere = data.panels
        .map((panel, index) => ({ panel, index }))
        .filter(({ panel }) => panel.phoneOnly && !panel.phoneFrame)
        .map(({ index }) => `${slug} panel ${index}`);
      expect(nowhere).toEqual([]);
    }
  });

  it('keep films inside their own project folder', () => {
    for (const { slug, data } of projects) {
      for (const panel of data.panels) {
        if (panel.type === 'film' && panel.src) {
          expect(panel.src).toMatch(new RegExp(`^/media/projects/${slug}/videos/films/`));
        }
      }
    }
  });
});

describe('site data', () => {
  it('links the home gallery only to existing case studies', () => {
    const slugs = new Set(projects.map((project) => project.slug));
    const links = [
      ...[home, home.aside]
        .flatMap((part) => [...(part?.featured ?? []), ...(part?.archive ?? [])])
        .map((link) => link.project),
      ...(home.off ?? []),
    ];
    expect(links.filter((slug) => !slugs.has(slug))).toEqual([]);
  });

  it('lists every small rendition with its width', () => {
    for (const image of Object.values(images)) {
      expect(image.small === undefined).toBe(image.smallWidth === undefined);
    }
  });
});
