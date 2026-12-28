/**
 * The side works (src/pages/side-works): there once the editor has put a work on the page,
 * so these run only then. To try them before: put a few works into src/data/works.json,
 * build, and take them out again.
 */
import type { Locator, Page } from '@playwright/test';
import { sideWorks } from '../routes';
import { expect, serveStandInImages, serveStandInVideos, test } from './fixtures';

test.skip(sideWorks.length === 0, 'there are no side works yet');

const work = (page: Page, index = 0) => page.locator('.work').nth(index);
const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('It is not on the page');
  return box;
};
/** The first work brought to the window's middle, where a press reaches it. */
async function openFirst(page: Page) {
  const first = work(page);
  await expect(first.locator('.work-open')).toBeVisible();
  await first.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const { width } = await boxOf(first.locator('.work-picture'));
  await first.locator('.work-open').click();
  return { first, width };
}

test.beforeEach(async ({ page }) => {
  await serveStandInImages(page);
  await serveStandInVideos(page);
});

test('one press opens a work with its words, and Back returns to the page', async ({
  page,
  errors,
}) => {
  await page.goto('/side-works/?wash=none');
  const { first, width } = await openFirst(page);
  const detail = page.locator('.work-detail');
  await expect(detail.getByRole('heading')).toHaveAccessibleName(sideWorks[0]?.title ?? '');
  await expect(first).toHaveAttribute('data-grown', '');
  const [picture, words] = await Promise.all([
    boxOf(first.locator('.work-picture')),
    boxOf(detail),
  ]);
  const window = page.viewportSize() ?? { width: 0, height: 0 };
  expect(picture.width).toBeGreaterThan(width * 0.99);
  // All of it is in the window, and its words are beside it or under it.
  expect(picture.x).toBeGreaterThanOrEqual(0);
  expect(picture.y).toBeGreaterThanOrEqual(0);
  expect(picture.x + picture.width).toBeLessThanOrEqual(window.width);
  expect(picture.y + picture.height).toBeLessThanOrEqual(window.height);
  expect(words.x >= picture.x + picture.width || words.y >= picture.y + picture.height).toBe(true);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(detail).toBeHidden();
  await expect(first.locator('.work-open')).toBeFocused();
  await expect(page).toHaveURL(/side-works/);
  // Escape closes one too, and so does the browser's own way back.
  await first.locator('.work-open').click();
  await expect(detail).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(detail).toBeHidden();
  await first.locator('.work-open').click();
  await expect(detail).toBeVisible();
  await page.goBack();
  await expect(detail).toBeHidden();
  await expect(page).toHaveURL(/side-works/);
  expect(errors).toEqual([]);
});

test('a video that was given its sound is silent again once it is put back', async ({ page }) => {
  await page.goto('/side-works/?wash=none');
  const film = page.locator('.work:has([data-player])').first();
  test.skip((await film.count()) === 0, 'no work has sound');
  await film.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await film.locator('.work-open').click();
  await expect(film).toHaveAttribute('data-grown', '');
  const muted = () => film.locator('video').evaluate((video: HTMLVideoElement) => video.muted);
  await film.getByRole('button', { name: /Sound: Off/ }).click();
  await expect.poll(muted).toBe(false);
  await page.keyboard.press('Escape');
  await expect.poll(muted).toBe(true);
});

test('no work comes to lie over another as the column goes round', async ({ page }) => {
  await page.goto('/side-works/?wash=none&webgl=off');
  await expect(work(page).locator('.work-open')).toBeVisible();
  const lying = await page.evaluate(async () => {
    const works = [...document.querySelectorAll('.work')];
    const over: string[] = [];
    for (let step = 0; step < 60; step++) {
      scrollBy({ top: innerHeight / 3, behavior: 'instant' });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      // From the top of its picture to the foot of its words: the box goes on below them.
      const boxes = works.map((element) => {
        const { left, right, top } = element.getBoundingClientRect();
        const bottom = element.querySelector('.work-words')?.getBoundingClientRect().bottom ?? top;
        return { left, right, top, bottom };
      });
      for (const [at, a] of boxes.entries()) {
        for (const [on, b] of boxes.entries()) {
          // (Far outside the window they are apart by other distances: nobody sees it.)
          const shows = Math.max(a.top, b.top) < innerHeight && Math.min(a.bottom, b.bottom) > 0;
          if (on <= at || !shows) continue;
          const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (across > 1 && down > 1) over.push(`${at} and ${on} at ${Math.round(scrollY)}`);
        }
      }
    }
    return over;
  });
  expect(lying).toEqual([]);
});

test('with reduced motion it is a plain page, with every work’s words', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/side-works/');
  await expect(page.locator('.work-open:visible')).toHaveCount(0);
  await expect(page.locator('.work .work-title')).toHaveText(sideWorks.map(({ title }) => title));
  for (const { text } of sideWorks) {
    if (text) await expect(page.locator('.works')).toContainText(text);
  }
});
