import type { Page } from '@playwright/test';
import { expect, settleAnimations, test } from './fixtures';

const text = '[data-webgl-scene="text"]';
const wechat = (page: Page) => page.locator('.wechat-label');
const code = (page: Page) => page.locator('.wechat-code');
const viewer = (page: Page) => page.locator('dialog.instagram-viewer');
/** How far the code's middle is from the window's, in CSS pixels, once it has come up. */
async function offCentre(page: Page) {
  await expect(code(page)).toHaveCSS('transform', 'none');
  await settleAnimations(page);
  return code(page).evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const { clientWidth, clientHeight } = document.documentElement;
    return (
      Math.max(Math.abs(left + right - clientWidth), Math.abs(top + bottom - clientHeight)) / 2
    );
  });
}
/** How much the rest of the page is out of focus: `none` when it is not. */
const veil = (page: Page) => page.locator('.bio').evaluate((bio) => getComputedStyle(bio).filter);
/** Whether the HTML's own letters are painted, or withheld for a canvas. */
const painted = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => getComputedStyle(element).webkitTextFillColor !== 'rgba(0, 0, 0, 0)');

/** Answers for Instagram, and notes what was asked of it: no test goes there. */
async function standInForInstagram(page: Page) {
  const asked: string[] = [];
  await page.context().route(/instagram\.com/, (route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<p>A profile</p>' });
  });
  return asked;
}

test.describe('the WeChat code', () => {
  test('is out of sight until it is asked for', async ({ page }) => {
    await page.goto('/contact/');
    await expect(code(page)).toBeHidden();
    await expect(wechat(page)).toHaveAttribute('aria-expanded', 'false');
    expect(await veil(page)).toBe('none');
  });

  test('pressing the word shows it and puts the page out of focus', async ({ page, errors }) => {
    await page.goto('/contact/?webgl=off');
    await wechat(page).focus();
    await page.keyboard.press('Enter');
    await expect(code(page)).toBeVisible();
    await expect(wechat(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(code(page)).toHaveAttribute('alt', /WeChat/);
    // It is in the middle of the window, by itself.
    expect(await offCentre(page)).toBeLessThan(1);
    await expect.poll(() => veil(page)).toMatch(/^blur\(/);
    // The word and its code stay sharp.
    await expect(page.locator('.wechat')).toHaveCSS('filter', 'none');
    await expect(code(page)).toHaveCSS('filter', 'none');

    await page.keyboard.press('Escape');
    await expect(code(page)).toBeHidden();
    await expect(wechat(page)).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => veil(page)).toBe('none');
    expect(errors).toEqual([]);
  });

  test('a press anywhere else puts it away', async ({ page, isMobile }) => {
    await page.goto('/contact/?webgl=off');
    if (isMobile) await wechat(page).tap();
    else await wechat(page).click();
    await expect(code(page)).toBeVisible();
    if (isMobile) await page.touchscreen.tap(200, 30);
    else await page.mouse.click(900, 700);
    await expect(wechat(page)).toHaveAttribute('aria-expanded', 'false');
  });

  test('with a mouse, the pointer on the word is enough', async ({ page, isMobile }) => {
    test.skip(isMobile, 'needs a mouse or trackpad');
    await page.goto('/contact/?webgl=off');
    await wechat(page).hover();
    await expect(code(page)).toBeVisible();
    await expect.poll(() => veil(page)).toMatch(/^blur\(/);
    // It may lie under the pointer in some windows: it takes nothing from the word.
    await expect(code(page)).toHaveCSS('pointer-events', 'none');
    expect(await offCentre(page)).toBeLessThan(1);
    await page.mouse.move(900, 700, { steps: 6 });
    await expect(code(page)).toBeHidden();
    await expect.poll(() => veil(page)).toBe('none');
  });
});

test.describe('Instagram', () => {
  test('with a mouse, the profile opens in a frame on the page', async ({
    page,
    isMobile,
    errors,
  }) => {
    test.skip(isMobile, 'on a phone the link leads to Instagram');
    const asked = await standInForInstagram(page);
    await page.goto('/contact/?webgl=off');
    const link = page.locator('a[data-instagram]');
    await expect(link).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(viewer(page)).toBeHidden();
    // Nothing is asked of Instagram before the visitor asks for it.
    expect(asked).toEqual([]);

    await link.click();
    await expect(viewer(page)).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/contact/');
    const frame = viewer(page).locator('iframe');
    await expect(frame).toHaveAttribute('src', 'https://www.instagram.com/nandocorrea/embed/');
    await expect(frame).toHaveAttribute('title', /Instagram/);
    await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);
    await expect(viewer(page).locator('.instagram-frame')).toHaveAttribute('data-loaded', '');
    await expect(viewer(page).locator('footer a')).toHaveAttribute(
      'href',
      'https://www.instagram.com/nandocorrea/',
    );
    await expect.poll(() => veil(page)).toMatch(/^blur\(/);

    await page.keyboard.press('Escape');
    await expect(viewer(page)).toBeHidden();
    await expect.poll(() => veil(page)).toBe('none');
    // Opened again, it is the same frame: Instagram is asked once.
    await link.click();
    await expect(viewer(page)).toBeVisible();
    await expect(viewer(page).locator('iframe')).toHaveCount(1);
    await viewer(page).getByRole('button', { name: 'Close' }).click();
    await expect(viewer(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('with a modifier key, or on a phone, the link leads to Instagram', async ({
    page,
    isMobile,
  }) => {
    await standInForInstagram(page);
    await page.goto('/contact/?webgl=off');
    const link = page.locator('a[data-instagram]');
    const opened = page.context().waitForEvent('page');
    if (isMobile) await link.tap();
    else await link.click({ modifiers: ['ControlOrMeta'] });
    expect((await opened).url()).toBe('https://www.instagram.com/nandocorrea/');
    await expect(viewer(page)).toBeHidden();
  });
});

test.describe('the words and the biography', () => {
  test('arrive as the page opens, then are the page’s HTML again', async ({
    page,
    isMobile,
    errors,
  }) => {
    test.skip(isMobile, 'the lettering needs a mouse or trackpad');
    // Tall enough for the whole biography: text below the window would wait there.
    await page.setViewportSize({ width: 1280, height: 1400 });
    await page.goto('/contact/');
    // Withheld from the first paint, for the scene to bring in.
    expect(await painted(page, '.bio')).toBe(false);
    expect(await painted(page, '.social-links a span')).toBe(false);
    await expect(page.locator(text)).toHaveAttribute('data-webgl-state', 'running', {
      timeout: 15_000,
    });
    // The scene has taken them over and draws them as they arrive.
    await expect(page.locator('.bio')).toHaveAttribute('data-webgl-text', '');
    await expect(page.locator('.bio > .webgl-surface.showing')).toHaveCount(1);
    // Then every canvas is put away and the page is its HTML.
    await expect(page.locator('.contact-page .webgl-surface.showing')).toHaveCount(0, {
      timeout: 40_000,
    });
    for (const selector of ['.bio', '.social-links a span', '.wechat-label']) {
      expect(await painted(page, selector)).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test('are simply there where the scene does not run', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/contact/');
    expect(await painted(page, '.bio')).toBe(true);
    await expect(page.locator(text)).toHaveAttribute('data-webgl-state', 'off');
    expect(await painted(page, '.social-links a span')).toBe(true);
  });

  test('are there if the scene cannot start', async ({ page, isMobile }) => {
    test.skip(isMobile, 'on a phone they are never withheld');
    // The scene's code never arrives.
    await page.route(/three|scenes/, (route) => route.abort());
    await page.goto('/contact/');
    await expect.poll(() => painted(page, '.bio'), { timeout: 8000 }).toBe(true);
  });
});
