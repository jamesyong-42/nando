import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, fontProviders } from 'astro/config';

/**
 * Readymag addressed each spread by its position in the publication: /1 is the intro,
 * /2 the gallery, then one number per case study in reading order, then Contact and a
 * Playground. Those numbered URLs keep working as redirects; the Playground is gone, and
 * its number leads to the gallery.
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
    [`/${projects.length + 4}`]: '/home/',
  };
}

/** The production origin, for canonical and Open Graph URLs. Set it where the site is built. */
const site = process.env.SITE_URL;

export default defineConfig({
  ...(site ? { site } : {}),
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'always',
  redirects: readymagRedirects(),
  // Fetch a page's HTML when a link is hovered or focused, so navigation (and the
  // cross-document view transition) starts without waiting for the network.
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  vite: {
    // three/webgpu is one ~800 KB module, loaded lazily by WebGL scenes only.
    // `pnpm check:bundle` enforces the real budgets (eager JS per page, three.js size).
    build: {
      chunkSizeWarningLimit: 900,
      rolldownOptions: {
        output: {
          // three.js gets a chunk to itself, under its own name. Left to the bundler, the
          // chunk is named after whatever small module of ours happens to share it, and
          // the tests and the bundle check that look for three.js by name find nothing.
          codeSplitting: {
            groups: [{ name: 'three.webgpu', test: /node_modules[\\/]three[\\/]/ }],
          },
        },
      },
    },
  },
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Space Grotesk',
      cssVariable: '--font-space-grotesk',
      // Astro derives metric-matched fallbacks from these, so text barely shifts on swap.
      fallbacks: ['Arial', 'sans-serif'],
      options: {
        variants: [
          {
            src: ['./src/assets/fonts/space-grotesk-latin.woff2'],
            weight: '300 700',
            style: 'normal',
          },
        ],
      },
    },
  ],
});
