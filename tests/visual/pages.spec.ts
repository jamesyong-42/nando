import { expect, test, type Page } from '@playwright/test';
import { pageRoutes, routeName } from '../routes';

// Screenshots must be deterministic: no motion, no video frames, no WebGL, no Vimeo.
// Every page is asked to hold still (`calm()` in src/scripts/lib/preferences.ts).

async function settle(page: Page) {
  // The scroll cue comes by the clock, not with the page (src/scripts/scroll-cue.ts).
  await page.addStyleTag({ content: '.scroll-cue { display: none !important; }' });
  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager';
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
  });
}

for (const route of pageRoutes) {
  test(`${route} matches the baseline`, async ({ page }) => {
    await page.route(/\.(mp4|webm)(\?|$)/, (request) => request.abort());
    await page.route(/vimeo\.com/, (request) => request.abort());
    // The opening page's gate holds it back for a moment (src/scripts/gate.ts), and a
    // visit deals the gallery's cards by chance (src/scripts/lib/deal.ts).
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem('motion', 'off');
        sessionStorage.setItem('gate', 'off');
        sessionStorage.setItem('deal', 'off');
      } catch {
        // A page without storage has none of them.
      }
    });
    await page.goto(route, { waitUntil: 'load' });
    await settle(page);
    await expect(page).toHaveScreenshot(`${routeName(route)}.png`, {
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
      // GIFs and animated SVGs keep playing regardless of `animations: 'disabled'`, so
      // they are masked out: also every drawing on a case study, as the owner's doodles
      // are SVGs like any other, and some of them draw themselves for ever.
      mask: [
        page.locator('img[src$=".gif"], img[src*="/animations/"], .panel-image img[src$=".svg" i]'),
      ],
      // Refactors must be pixel-identical. Loosen per call only for intended changes.
      threshold: 0,
      maxDiffPixels: 0,
      timeout: 15_000,
    });
  });
}
