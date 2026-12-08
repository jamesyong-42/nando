import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The gate of the opening page (src/scripts/gate.ts): the other tests run without it.
test.use({ gate: true });

const gateOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.gate);

/** Keeps the signature's picture back, which the gate waits for, until `arrive()`. */
async function holdSignature(page: Page) {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/nando-wordmark\.svg/, async (route) => {
    await arrived;
    await route.continue();
  });
  return arrive;
}

/** Where the signature's box is, against the middle of the window. */
const signature = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.intro-signature')?.getBoundingClientRect();
    if (!box) throw new Error('no signature');
    return {
      x: box.left + box.width / 2 - document.documentElement.clientWidth / 2,
      y: box.top + box.height / 2 - window.innerHeight / 2,
      left: box.left,
      top: box.top,
      width: box.width,
    };
  });

test('the opening page waits behind its gate, then opens', async ({ page, errors }) => {
  const arrive = await holdSignature(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  // Waiting: the signature in the middle of the window, the bar short of full, the
  // lettering withheld, and no scrolling.
  expect(await gateOf(page)).toBe('loading');
  const bar = page.getByRole('progressbar', { name: 'Loading' });
  await expect(bar).toBeVisible();
  const waiting = await signature(page);
  expect(Math.abs(waiting.x)).toBeLessThan(1.5);
  expect(Math.abs(waiting.y)).toBeLessThan(1.5);
  expect(
    await page.evaluate(() =>
      getComputedStyle(document.querySelector('.intro-type') ?? document.body).getPropertyValue(
        '-webkit-text-fill-color',
      ),
    ),
  ).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.waitForTimeout(1200);
  expect(await gateOf(page)).toBe('loading');
  expect(Number(await bar.getAttribute('aria-valuenow'))).toBeLessThan(100);

  // What it waited for arrives: the page opens, the signature goes to its place, and
  // the page scrolls.
  arrive();
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
  await expect(bar).toBeHidden();
  const placed = await signature(page);
  expect(placed.width).toBeLessThanOrEqual(waiting.width);
  expect(
    await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector('.intro-signature') ?? document.body);
      return [style.translate, style.scale];
    }),
  ).toEqual(['none', 'none']);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
  expect(errors).toEqual([]);
});

test('nothing travels for a visitor who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const arrive = await holdSignature(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBe('loading');
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  const waiting = await signature(page);
  arrive();
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
  const placed = await signature(page);
  expect(placed.left).toBeCloseTo(waiting.left, 1);
  expect(placed.top).toBeCloseTo(waiting.top, 1);
});

test('a page that is come back to, or reached at a place in it, has no gate', async ({ page }) => {
  await page.goto('/#project-index', { waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBeUndefined();

  // Left scrolled down, a reload finds the page where it was.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(600);
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBeUndefined();

  // The gallery's own page never had one.
  await page.goto('/home/', { waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBeUndefined();
  await expect(page.locator('.gate-bar')).toHaveCount(0);
});

test('a reload at the top of the page opens with the gate again', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
  const arrive = await holdSignature(page);
  await page.reload({ waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBe('loading');
  arrive();
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
});
