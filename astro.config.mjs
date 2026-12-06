import { defineConfig } from 'astro/config';
import { readdirSync, readFileSync } from 'node:fs';

// Readymag also addresses each spread by its position in the publication.
const projectDirectory = new URL('./src/content/projects/', import.meta.url);
const projectRoutes = readdirSync(projectDirectory)
  .filter((name) => name.endsWith('.json'))
  .map((name) => {
    const { order } = JSON.parse(readFileSync(new URL(name, projectDirectory), 'utf8'));
    return [`/${order + 2}`, `/${name.slice(0, -5)}/`];
  });

export default defineConfig({
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'always',
  redirects: {
    '/1': '/intro/',
    '/2': '/home/',
    ...Object.fromEntries(projectRoutes),
    [`/${projectRoutes.length + 3}`]: '/contact/',
    [`/${projectRoutes.length + 4}`]: '/playground/',
  },
});
