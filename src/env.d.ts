// Plain TypeScript, and therefore type-aware ESLint, cannot read `.astro` files; Astro's
// language server and `astro check` can, and they take precedence over this fallback.
// It lets `.ts` files such as component tests import components as typed values.
declare module '*.astro' {
  import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
  const component: AstroComponentFactory;
  export default component;
}
