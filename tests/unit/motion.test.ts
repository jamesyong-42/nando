import { expect, it } from 'vitest';
import { sources } from './sources';

/**
 * The site does not ask whether the system wants less motion: the owner's decision of
 * December 2026, after phones that had it set showed the site with nothing moving. What
 * holds a page still is the page's own mark (`calm()` in src/scripts/lib/preferences.ts),
 * so nothing in the site may so much as name the media feature.
 */
it('nothing in the site asks whether the system wants less motion', () => {
  const asking = sources('components', 'layouts', 'lib', 'pages', 'scripts', 'styles', 'webgl')
    .filter(({ text }) => /prefers-reduced-motion|reducedMotion/i.test(text))
    .map(({ path }) => path);
  expect(asking).toEqual([]);
});
