/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// Unit and component tests run in Node with Astro's Vite setup, so `astro:*` modules,
// JSON imports and the Container API work as they do in the site build.
export default getViteConfig({
  test: {
    include: [
      'src/**/*.test.ts',
      'scripts/**/*.test.ts',
      'editor/**/*.test.ts',
      'tests/unit/**/*.test.ts',
    ],
    environment: 'node',
  },
});
