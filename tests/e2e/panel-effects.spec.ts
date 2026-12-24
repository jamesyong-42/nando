import type { Locator, Page } from '@playwright/test';
import { projectFile, slugsInOrder } from '../routes';
import { expect, serveStandInImages, serveStandInVideos, test } from './fixtures';

/**
 * How a case study's pictures and videos answer the pointer and the scroll: the three
 * switches of the editor (src/lib/panel-effects.ts). What a page says of its panels is the
 * components' tests' business; here a page is given what a test needs in its HTML.
 * Without the scenes: where they are drawn in software, their first frame can hold up the
 * page's for seconds.
 */

/** The first case study with a picture or loop that `finds` something, as an address. */
const pageWith = (finds: (panel: { type: string; src?: string }) => boolean) =>
  slugsInOrder.find((slug) => projectFile(slug).panels.some(finds));
/** A page with several pictures on it. */
const pictures = slugsInOrder.find(
  (slug) => projectFile(slug).panels.filter((panel) => panel.type === 'image').length > 4,
);

/** A picture that leans, some way down the page. */
const picture = (page: Page) => page.locator('.panel[data-lean="frame"]:has(.card-frame)').last();

/** Changes each panel's tag as the page is served, before any script sees it. */
async function serve(page: Page, slug: string, change: (tag: string) => string) {
  await page.route(new RegExp(`/${slug}/(\\?|$)`), async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    await route.fulfill({
      response,
      body: html.replace(/<div class="panel [^>]*>/g, (tag) => change(tag)),
    });
  });
}
const without = (tag: string, name: string) =>
  tag.replace(new RegExp(` data-${name}=("[^"]*"|\\S+?(?=[\\s>]))`), '');

/** Scrolls until a panel's top is `share` of the way down the window. */
const bring = (panel: Locator, share: number) =>
  panel.evaluate((element, at) => {
    const { top } = element.getBoundingClientRect();
    window.scrollBy({ top: top - innerHeight * at, behavior: 'instant' });
  }, share);

test.beforeEach(async ({ page }) => {
  await serveStandInImages(page);
  await serveStandInVideos(page);
});

test.describe('the lean', () => {
  test.skip(({ isMobile }) => isMobile, 'the lean needs a mouse');

  /** Puts the pointer near a corner of a panel. */
  async function touch(page: Page, panel: Locator) {
    await panel.evaluate((element) =>
      element.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    const box = await panel.boundingBox();
    if (!box) throw new Error('The panel is not on the page');
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.4);
    await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.4, { steps: 3 });
  }

  test('an animation leans as a picture does, without a canvas', async ({ page, errors }) => {
    const animated = (panel: { src?: string }) => /\.gif$/i.test(panel.src ?? '');
    const slug = pageWith(animated);
    test.skip(!slug, 'no page has an animated picture');
    await page.route(/\.gif(\?|$)/, (route) =>
      route.fulfill({
        contentType: 'image/gif',
        body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
      }),
    );
    await page.goto(`/${slug ?? ''}/?wash=none&webgl=off`);
    const panel = page.locator('.panel[data-lean]:has(img[src$=".gif"])').first();
    await touch(page, panel);
    await expect(panel).toHaveAttribute('data-tilt', '');
    const frame = panel.locator('.card-frame');
    await expect
      .poll(() => frame.evaluate((element) => getComputedStyle(element).transform))
      .toMatch(/^matrix3d\(/);
    await expect(frame.locator('canvas')).toHaveCount(0);
    await page.mouse.move(3, 3);
    await expect(panel).not.toHaveAttribute('data-tilt', { timeout: 8_000 });
    expect(await frame.evaluate((element) => getComputedStyle(element).transform)).toBe('none');
    expect(errors).toEqual([]);
  });

  test('a panel that has it switched off does not lean', async ({ page }) => {
    const slug = pictures ?? '';
    // The marks the switch takes away: the pictures are found by their frames instead.
    await serve(page, slug, (tag) => without(tag, 'lean'));
    await page.goto(`/${slug}/?wash=none&webgl=off`);
    const panel = page.locator('.panel[data-card="framed"]:has(.card-frame)').last();
    await touch(page, panel);
    await page.waitForTimeout(400);
    await expect(panel).not.toHaveAttribute('data-tilt');
    expect(
      await panel.locator('.card-frame').evaluate((element) => getComputedStyle(element).transform),
    ).toBe('none');
  });
});

test.describe('the travel', () => {
  test.skip(({ isMobile }) => isMobile, 'the same script moves a phone canvas');

  /** How far a panel's content is from where the panel is set. */
  const moved = (panel: Locator) =>
    panel.evaluate((element) => {
      const content = element.querySelector('.panel-content');
      if (!content) return Number.NaN;
      return content.getBoundingClientRect().top - element.getBoundingClientRect().top;
    });

  test('a panel that has it switched off stands at its frame', async ({ page }) => {
    const slug = pictures ?? '';
    await serve(page, slug, (tag) => without(without(tag, 'desk-motion'), 'phone-motion'));
    await page.goto(`/${slug}/?wash=none&webgl=off`);
    for (const share of [0.9, 0.4, 0.1]) {
      await bring(picture(page), share);
      await page.waitForTimeout(100);
      expect(await moved(picture(page))).toBe(0);
    }
  });

  test('the gentle one is at its place in the middle of the window', async ({ page }) => {
    const slug = pictures ?? '';
    await serve(page, slug, (tag) =>
      without(tag, 'desk-motion').replace(/>$/, ' data-desk-motion="gentle">'),
    );
    await page.goto(`/${slug}/?wash=none&webgl=off`);
    const panel = picture(page);
    await panel.evaluate((element) =>
      element.scrollIntoView({ block: 'center', behavior: 'instant' }),
    );
    await expect.poll(() => moved(panel)).toBe(0);
    // As it comes in, it is a little below that; as it leaves, a little above.
    await bring(panel, 0.95);
    await expect.poll(() => moved(panel)).toBeGreaterThan(4);
    expect(await moved(panel)).toBeLessThan(30);
    await bring(panel, -0.3);
    await expect.poll(() => moved(panel)).toBeLessThan(-0.5);
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('the gentle one stands still', async ({ page }) => {
      const slug = pictures ?? '';
      await serve(page, slug, (tag) =>
        without(tag, 'desk-motion').replace(/>$/, ' data-desk-motion="gentle">'),
      );
      await page.goto(`/${slug}/?wash=none&webgl=off`);
      await bring(picture(page), 0.9);
      await page.waitForTimeout(150);
      expect(await moved(picture(page))).toBe(0);
    });
  });
});

test.describe('the rise', () => {
  test.use({ rise: true });
  const translate = (panel: Locator) =>
    panel.evaluate((element) => (element as HTMLElement).style.translate);
  /** Where a panel is set, in the page: what nothing may have changed once it has risen. */
  const place = (panel: Locator) =>
    panel.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);

  test('a picture comes up as it appears, once, and ends exactly in place', async ({
    page,
    errors,
  }) => {
    const slug = pictures ?? '';
    // Every picture rises, whatever its travel.
    await serve(page, slug, (tag) =>
      without(tag, 'rise').replace(/>$/, ' data-rise="desktop phone">'),
    );
    await page.goto(`/${slug}/?wash=none&webgl=off&rise=off`);
    const panel = picture(page);
    const set = await place(panel);
    expect(await translate(panel)).toBe('');

    await page.goto(`/${slug}/?wash=none&webgl=off&rise=on`);
    // It waits below its place, by about ten pixels in a window 1728 wide.
    await expect.poll(() => translate(panel)).toMatch(/^0(px)? \d/);
    const below = (await place(panel)) - set;
    expect(below).toBeGreaterThan(5);
    expect(below).toBeLessThan(14);
    await bring(panel, 0.6);
    await expect.poll(() => translate(panel)).toBe('');
    expect(await place(panel)).toBeCloseTo(set, 1);

    // Out of the window and back in: it is there.
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(100);
    await bring(panel, 0.8);
    await page.waitForTimeout(60);
    expect(await translate(panel)).toBe('');
    expect(errors).toEqual([]);
  });

  test('what is in the window as the page opens is in its place', async ({ page }) => {
    const slug = pictures ?? '';
    await serve(page, slug, (tag) => {
      const marked = without(tag, 'rise').replace(/>$/, ' data-rise="desktop phone">');
      // Every panel at the top of the page.
      return marked.replace(/style="/, 'style="top:40px !important;');
    });
    await page.goto(`/${slug}/?wash=none&webgl=off`);
    await page.waitForTimeout(300);
    expect(await translate(page.locator('.panel[data-rise]').first())).toBe('');
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('nothing rises', async ({ page }) => {
      const slug = pictures ?? '';
      await page.goto(`/${slug}/?wash=none&webgl=off`);
      await page.waitForTimeout(300);
      expect(await translate(picture(page))).toBe('');
    });
  });
});
