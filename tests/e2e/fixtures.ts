import { test as base, expect, type Page } from '@playwright/test';

/**
 * Shared fixtures for browser tests.
 * - Videos and Vimeo are blocked: tests must pass without Git LFS media or network access.
 * - `errors` collects uncaught exceptions and console errors (failed media loads excluded).
 */
export const test = base.extend<{ errors: string[] }>({
  page: async ({ page }, use) => {
    await page.route(/\.(mp4|webm)(\?|$)/, (route) => route.abort());
    await page.route(/vimeo\.com/, (route) => route.abort());
    await use(page);
  },
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`${error.name}: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        errors.push(message.text());
      }
    });
    await use(errors);
  },
});

export { expect };

/** Waits for entrance animations (e.g. the intro fade-in) to finish; infinite ones are ignored. */
export async function settleAnimations(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
}
