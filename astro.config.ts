import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';

/**
 * Readymag addressed each spread by its position in the publication: /1 is the intro,
 * /2 the gallery, then one number per case study in reading order, then Contact and
 * Playground. Those numbered URLs keep working as redirects.
 */
function readymagRedirects(): Record<string, string> {
  const directory = new URL('./src/content/projects/', import.meta.url);
  const projects = readdirSync(directory)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const { order } = JSON.parse(readFileSync(new URL(name, directory), 'utf8')) as {
        order: number;
      };
      return [`/${order + 2}`, `/${name.slice(0, -'.json'.length)}/`] as const;
    });
  return {
    '/1': '/intro/',
    '/2': '/home/',
    ...Object.fromEntries(projects),
    [`/${projects.length + 3}`]: '/contact/',
    [`/${projects.length + 4}`]: '/playground/',
  };
}

export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'always',
  redirects: readymagRedirects(),
});
