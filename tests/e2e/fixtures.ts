import { test as base, expect, type Page } from '@playwright/test';
import { STAND_IN_VIDEO } from './stand-in-video';

/**
 * Shared fixtures for browser tests.
 * - Videos and Vimeo are blocked: tests must pass without Git LFS media or network access.
 * - `errors` collects uncaught exceptions and console errors (failed media loads excluded).
 * - The scroll cue (src/scripts/scroll-cue.ts) is turned off: it comes and goes by the
 *   clock, over pictures that tests compare. A test of the cue itself asks for it with
 *   `test.use({ cue: true })`.
 * - The effects are as strong as they were designed, whatever the site is set to
 *   (src/lib/effects.ts): tests measure them.
 * - The opening page's gate (src/scripts/gate.ts) is turned off too: it holds the page
 *   back for a moment that depends on what loads. Its own tests use `{ gate: true }`.
 * - The gallery stands in its file's order (src/scripts/lib/deal.ts): a visit deals its
 *   cards by chance. The deal's own tests use `{ deal: true }`.
 * - A case study's pictures stand where they are set as they come in, without the rise
 *   (src/scripts/rise.ts): it moves them by the clock. Its own tests use `{ rise: true }`.
 * - A test that needs a page at rest asks for one with `test.use({ calm: true })`, or with
 *   `holdStill(page)` before the page opens: nothing moves there, no scene runs, and
 *   every video waits (`calm()` in src/scripts/lib/preferences.ts). The system's wish for
 *   less motion does none of that: the site does not ask about it.
 */
export const test = base.extend<{
  errors: string[];
  cue: boolean;
  gate: boolean;
  deal: boolean;
  rise: boolean;
  calm: boolean;
}>({
  cue: [false, { option: true }],
  gate: [false, { option: true }],
  deal: [false, { option: true }],
  rise: [false, { option: true }],
  calm: [false, { option: true }],
  page: async ({ page, cue, gate, deal, rise, calm }, use) => {
    await page.route(/\.(mp4|webm)(\?|$)/, (route) => route.abort());
    await page.route(/vimeo\.com/, (route) => route.abort());
    // The effects as they were designed, whatever strengths the site is set to
    // (src/data/effects.json, said on each page's root): taken away as the root is made,
    // before any of the page's scripts run.
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        const root = document.documentElement as HTMLElement | null;
        if (!root) return;
        observer.disconnect();
        delete root.dataset.tune;
        root.style.removeProperty('--tune-marquee');
      }).observe(document, { childList: true });
    });
    if (!cue) {
      await page.addInitScript(() => {
        try {
          sessionStorage.setItem('cue', 'off');
        } catch {
          // A page without storage (about:blank) has no cue either.
        }
      });
    }
    if (!gate) {
      await page.addInitScript(() => {
        try {
          sessionStorage.setItem('gate', 'off');
        } catch {
          // A page without storage has no gate either.
        }
      });
    }
    if (!deal) {
      await page.addInitScript(() => {
        try {
          sessionStorage.setItem('deal', 'off');
        } catch {
          // A page without storage is not dealt either.
        }
      });
    }
    if (!rise) {
      await page.addInitScript(() => {
        try {
          sessionStorage.setItem('rise', 'off');
        } catch {
          // A page without storage has nothing that rises either.
        }
      });
    }
    if (calm) await holdStill(page);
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

/**
 * The pages this one opens from now on hold still, as the site's `?motion=off` has them
 * (kept for the tab, as the site keeps it).
 */
export async function holdStill(page: Page) {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('motion', 'off');
    } catch {
      // A page without storage has nothing of the site's in it.
    }
  });
}

/**
 * Leaves the drawings and animations on a case study out of the pictures taken of the
 * pages this one opens from now on. The owner lays doodles about the pages in the editor,
 * some over a corner of the copy, and some of them draw themselves for ever: two pictures
 * of the copy under one are never the same. For tests that compare copy pixel for pixel.
 */
export async function withoutDoodles(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent =
        '.panel-image img:is([src$=".svg" i], [src$=".gif" i]) { visibility: hidden !important; }';
      document.head.append(style);
    });
  });
}

/** A 9 × 16 gradient, as a PNG. */
const STAND_IN_IMAGE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAkAAAAQCAIAAABLKsIUAAAA7UlEQVR42hXPIbaGIQiE4bucfxFkM9lMNr/ZTDaTzWQz2RVdP+pz5szw9xNEUMEEBBdCSKGEv19DGtqwBg1vRCMb1Z4poqhiCooroaRS+qwjHe1Yh453opOd6s8MMdQwA8ONMNIoezaQgQ5swMAHMchBjWffulf0Mt85BCQUzyYy0YlNmPgkJjmp+cwRRx3zL+VOOOmUP1vIQhe2YOGLWOSi1rNAAg0svioPIsig4tlGNrqxDRvfxCY3tZ8lkmhi+e3zJJJMKp8d5KAHO3DwQxzyUOdZIYUWVt9TXkSRRdWzi1z0YhcufolLXuryD6nW0vHPLSZoAAAAAElFTkSuQmCC',
  'base64',
);

/**
 * Answers every request for site media with a small stand-in picture. For tests of
 * scenes that draw page images: they then pass without the real files (in CI, Git LFS
 * media are pointer files that no browser can decode).
 */
export async function serveStandInImages(page: Page) {
  await page.route(/\/media\/.*\.(avif|webp|jpe?g|png)(\?|$)/, (route) =>
    route.fulfill({ contentType: 'image/png', body: STAND_IN_IMAGE }),
  );
}

/**
 * Answers every request for one of the site's videos with two seconds of a test card
 * with a tone. For tests of what plays them: the real files are not there in CI, and
 * the test browser cannot play their format.
 */
export async function serveStandInVideos(page: Page) {
  const body = Buffer.from(STAND_IN_VIDEO, 'base64');
  await page.route(/\/media\/.*\.(mp4|webm)(\?|$)/, (route) => {
    // In parts, as a server gives a video: a browser cannot seek in one it was not.
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
    const from = Number(range?.[1] ?? 0);
    const to = range?.[2] ? Number(range[2]) : body.length - 1;
    return route.fulfill({
      status: range ? 206 : 200,
      contentType: 'video/webm',
      headers: {
        'accept-ranges': 'bytes',
        ...(range && { 'content-range': `bytes ${from}-${to}/${body.length}` }),
      },
      body: body.subarray(from, to + 1),
    });
  });
}

/**
 * Waits for entrance animations (e.g. the intro fade-in) to finish; infinite ones are
 * ignored. One that is taken away before its end has settled too: the contact page's
 * wait for its lettering ends that way when the scene starts (see webgl.css).
 */
export async function settleAnimations(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
}
