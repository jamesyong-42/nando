import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The gate of the opening page (src/scripts/gate.ts): the other tests run without it.
test.use({ gate: true });

const gateOf = (page: Page) => page.evaluate(() => document.documentElement.dataset.gate);

/**
 * Keeps the signature's picture back until `arrive()`: the gallery's navigation shows it
 * in the first windows, so the gate waits for it. (The spread's own signature is part
 * of the page.)
 */
async function holdSignature(page: Page) {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/nando-wordmark\.svg/, async (route) => {
    await arrived;
    await route.continue();
  });
  return arrive;
}

/** Where the spread's signature is, and how far it is drawn and inked (0…1). */
const signature = (page: Page) =>
  page.evaluate(() => {
    const drawing = document.querySelector('.signature');
    const box = drawing?.getBoundingClientRect();
    const first = drawing?.querySelector('path');
    if (!drawing || !box || !first) throw new Error('no signature');
    return {
      left: box.left,
      top: box.top,
      width: box.width,
      drawn: Number(getComputedStyle(drawing).getPropertyValue('--drawn')),
      inked: Number(getComputedStyle(first).fillOpacity),
    };
  });

test('the opening page waits behind its gate, then opens', async ({ page, errors }) => {
  const arrive = await holdSignature(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  // Waiting: the bar short of full, the signature in its place and drawn in line as far
  // as the bar has got, the lettering withheld, and no scrolling.
  expect(await gateOf(page)).toBe('loading');
  const bar = page.getByRole('progressbar', { name: 'Loading' });
  await expect(bar).toBeVisible();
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
  const shown = Number(await bar.getAttribute('aria-valuenow'));
  expect(shown).toBeLessThan(100);
  const waiting = await signature(page);
  expect(waiting.drawn).toBeGreaterThan(0);
  expect(Math.abs(waiting.drawn * 100 - shown)).toBeLessThan(5);
  expect(waiting.inked).toBe(0);

  // What it waited for arrives: the page opens, the signature is inked where it has
  // stood all along, and the page scrolls.
  arrive();
  await expect.poll(() => gateOf(page), { timeout: 10_000 }).toBeUndefined();
  await expect(bar).toBeHidden();
  await expect.poll(async () => (await signature(page)).inked).toBe(1);
  const placed = await signature(page);
  expect(placed.drawn).toBe(1);
  expect([placed.left, placed.top, placed.width]).toEqual([
    waiting.left,
    waiting.top,
    waiting.width,
  ]);
  // It is not drawn a second time, now that the gate has gone.
  expect(
    await page.evaluate(() => document.querySelector('.signature')?.getAnimations().length),
  ).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(400);
  expect(errors).toEqual([]);
});

test('nothing is drawn or travels for a visitor who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const arrive = await holdSignature(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  expect(await gateOf(page)).toBe('loading');
  await expect(page.getByRole('progressbar', { name: 'Loading' })).toBeVisible();
  // Nothing is drawn either: the signature waits as it is.
  const waiting = await signature(page);
  expect([waiting.drawn, waiting.inked]).toEqual([1, 1]);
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
