import { readdirSync, readFileSync } from 'node:fs';
import type { AstroIntegration } from 'astro';
import { defineConfig, fontProviders } from 'astro/config';
import { oldAddresses } from './src/lib/old-addresses.ts';

const PROJECTS = new URL('./src/content/projects/', import.meta.url);
const projectFiles = () => readdirSync(PROJECTS).filter((name) => name.endsWith('.json'));

/**
 * Readymag addressed each spread by its position in the publication: /1 is the intro,
 * /2 the gallery, then one number per case study in reading order, then Contact and a
 * Playground. Those numbered URLs keep working as redirects; the Playground is gone, and
 * its number leads to the gallery.
 */
function readymagRedirects(): Record<string, string> {
  const projects = projectFiles().map((name) => {
    const { order } = JSON.parse(readFileSync(new URL(name, PROJECTS), 'utf8')) as {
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

/**
 * The WordPress site that had the domain before had its projects at /home/project/<name>:
 * each of those addresses leads to its case study here (src/lib/old-addresses.ts).
 */
function wordpressRedirects(): Record<string, string> {
  return oldAddresses(projectFiles().map((name) => name.slice(0, -'.json'.length)));
}

/**
 * A project that is switched off (`off` in src/data/home.json) has no page: its address
 * leads to the gallery, for whoever still has it. Only where the site is built: on the
 * development server the page is there, for the editor.
 */
function switchedOff(): AstroIntegration {
  return {
    name: 'switched-off',
    hooks: {
      'astro:config:setup': ({ command, updateConfig }) => {
        if (command !== 'build') return;
        const { off = [] } = JSON.parse(
          readFileSync(new URL('./src/data/home.json', import.meta.url), 'utf8'),
        ) as { off?: string[] };
        updateConfig({
          redirects: Object.fromEntries(off.map((slug) => [`/${slug}`, '/home/'])),
        });
      },
    },
  };
}

/** The production origin, for canonical and Open Graph URLs. Set it where the site is built. */
const site = process.env.SITE_URL;

export default defineConfig({
  ...(site ? { site } : {}),
  output: 'static',
  devToolbar: { enabled: false },
  trailingSlash: 'always',
  redirects: { ...readymagRedirects(), ...wordpressRedirects() },
  integrations: [switchedOff()],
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
