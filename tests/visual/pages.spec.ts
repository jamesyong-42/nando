import { expect, test, type Page } from '@playwright/test';
import { pageRoutes, routeName } from '../routes';

// Screenshots must be deterministic: no motion, no video frames, no WebGL, no Vimeo.
test.use({ reducedMotion: 'reduce' });

async function settle(page: Page) {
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
    await page.goto(route, { waitUntil: 'load' });
    await settle(page);
    await expect(page).toHaveScreenshot(`${routeName(route)}.png`, {
      fullPage: true,
      animations: 'disabled',
      caret: 'hide',
      // GIFs and animated SVGs (e.g. the sound indicator) keep playing regardless of
      // `animations: 'disabled'`, so they are masked out.
      mask: [page.locator('img[src$=".gif"], img[src*="/animations/"]')],
      // Refactors must be pixel-identical. Loosen per call only for intended changes.
      threshold: 0,
      maxDiffPixels: 0,
      timeout: 15_000,
    });
  });
}
