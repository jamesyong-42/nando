import type { Page } from '@playwright/test';
import { expect, serveStandInImages, test } from './fixtures';

// The gallery's deal (src/scripts/lib/deal.ts): the other tests run without it.
test.use({ deal: true });

/** A card as it stands: whose it is, whose place it has, its corners and where it is. */
interface Card {
  featured: number;
  place: number;
  corners: string;
  top: number;
  left: number;
  fixed: boolean;
}

const cardsOf = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.project-card')].map((card): Card => {
      const box = card.getBoundingClientRect();
      return {
        featured: Number(card.dataset.featured),
        place: Number(card.style.getPropertyValue('--place')),
        corners: card.style.getPropertyValue('--radius'),
        top: Math.round((box.top + scrollY) * 10) / 10,
        left: Math.round(box.left * 10) / 10,
        fixed: card.classList.contains('desktop-only'),
      };
    }),
  );
const byPlace = (cards: Card[]) => cards.toSorted((a, b) => a.place - b.place);
const projectsOf = (cards: Card[]) => byPlace(cards).map((card) => card.featured);
const placesOf = (cards: Card[]) =>
  byPlace(cards).map(({ place, top, left }) => [place, top, left]);

test('a visit deals every project once, into the places as designed', async ({ page, errors }) => {
  await page.goto('/home/?deal=off');
  const designed = await cardsOf(page);
  expect(projectsOf(designed)).toEqual(designed.map((_, at) => at));

  await page.goto('/home/?deal=7');
  const dealt = await cardsOf(page);
  expect(projectsOf(dealt)).not.toEqual(projectsOf(designed));
  expect(projectsOf(dealt).toSorted((a, b) => a - b)).toEqual(projectsOf(designed));
  expect(placesOf(dealt)).toEqual(placesOf(designed));
  const corners = (cards: Card[]) => cards.map((card) => card.corners).toSorted();
  expect(corners(dealt)).toEqual(corners(designed));
  // A card that phones do not show has no place there to give away.
  for (const card of dealt) if (card.fixed) expect(card.place).toBe(card.featured);
  expect(errors).toEqual([]);
});

test('another visit gets another deal', async ({ page }) => {
  const visits = new Set<string>();
  for (let visit = 0; visit < 3; visit++) {
    await page.goto('/home/?webgl=off');
    visits.add(projectsOf(await cardsOf(page)).join());
    // What a tab keeps goes with it: a new one starts with nothing.
    await page.evaluate(() => sessionStorage.clear());
  }
  expect(visits.size).toBeGreaterThan(1);
});

test('a visit keeps its deal, from page to page and after Back', async ({ page }) => {
  await serveStandInImages(page);
  await page.goto('/home/?wash=none&webgl=off');
  const dealt = projectsOf(await cardsOf(page));
  await page.reload();
  expect(projectsOf(await cardsOf(page))).toEqual(dealt);

  await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' }));
  const card = page.locator('.project-card:not(.desktop-only)').nth(3);
  await card.focus();
  const left = await page.evaluate(() => scrollY);
  await page.keyboard.press('Enter');
  await expect(page).not.toHaveURL(/\/home\//);
  await page.goBack();
  await expect(page).toHaveURL(/\/home\//);
  expect(projectsOf(await cardsOf(page))).toEqual(dealt);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(left, -1);

  // The opening page shows the same gallery.
  await page.goto('/?webgl=off');
  expect(projectsOf(await cardsOf(page))).toEqual(dealt);
});

test('the keyboard follows the cards from the top of the page', async ({ page }) => {
  await page.goto('/home/?deal=21&webgl=off');
  const shown = (await cardsOf(page)).filter((card) => card.top > 0);
  expect(shown.map((card) => card.top)).toEqual(
    shown.map((card) => card.top).toSorted((a, b) => a - b),
  );
  await page.locator('.project-card:visible').first().focus();
  await page.keyboard.press('Tab');
  const second = await page.locator('.project-card:visible').nth(1).getAttribute('data-featured');
  await expect(page.locator(':focus')).toHaveAttribute('data-featured', second ?? '');
});

test('no card is seen before it is dealt, or moves afterwards', async ({ page }) => {
  // Every change of the cards' order or place, and every frame, in the order they come.
  await page.addInitScript(() => {
    const seen = new Set<string>();
    Object.assign(window, { seen });
    const frame = () => {
      const cards = [...document.querySelectorAll<HTMLElement>('.project-card')];
      const shown = cards.filter((card) => getComputedStyle(card).visibility === 'visible');
      if (shown.length > 0) {
        seen.add(
          shown
            .map((card) => `${card.dataset.featured}:${card.style.getPropertyValue('--y')}`)
            .join(),
        );
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.goto('/home/?deal=7');
  const seen = () => page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen]);
  // A busy machine may take its time over the first frame; the scenes start after it.
  await expect.poll(async () => (await seen()).length).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await seen()).toHaveLength(1);
});

test('withholds the cards of a page that has not arrived whole', async ({ page }) => {
  // The page as far as its first cards: the script that deals them is still to come.
  await page.route('**/home/', async (route) => {
    const whole = await (await route.fetch()).text();
    const third = whole.split('<a href=').slice(0, 4).join('<a href=');
    await route.fulfill({ contentType: 'text/html', body: third });
  });
  await page.goto('/home/');
  await expect(page.locator('.project-card').first()).toBeHidden();
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });
  test('the gallery stands in its own order', async ({ page }) => {
    await page.goto('/home/');
    const first = page.locator('.project-card').first();
    await expect(first).toBeVisible();
    await expect(first).toHaveAttribute('data-featured', '0');
  });
});
