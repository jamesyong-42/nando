import { expect, test } from './fixtures';

const strings = '[data-webgl-scene="intro-strings"]';
const lens = '[data-webgl-scene="lens-frame"]';
// The wrapper has no height of its own, so check an actual rule line.
const rule = '.intro-rules i >> nth=0';

test.describe('with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'the intro strings need a mouse or trackpad');

  test('the intro rules become strings that can be plucked', async ({ page, errors }) => {
    await page.goto('/');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(host).toHaveAttribute('data-webgl-backend', /^(webgpu|webgl2)$/);
    await expect(host.locator('canvas')).toHaveCount(1);
    await expect(page.locator(rule)).toBeHidden();

    await page.mouse.move(300, 40);
    await page.mouse.move(330, 220, { steps: 12 });
    await expect(host).toHaveAttribute('data-webgl-active', '');
    // The strings settle and the render loop goes back to sleep.
    await expect(host).not.toHaveAttribute('data-webgl-active', { timeout: 12_000 });
    expect(errors).toEqual([]);
  });

  test('?webgl=off keeps the HTML rules', async ({ page }) => {
    await page.goto('/?webgl=off');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'off');
    await expect(host).toHaveAttribute('data-webgl-reason', 'disabled with ?webgl=off');
    await expect(host.locator('canvas')).toHaveCount(0);
    await expect(page.locator(rule)).toBeVisible();
  });
});

test('touch screens keep the HTML rules', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch screens only');
  await page.goto('/');
  await expect(page.locator(strings)).toHaveAttribute(
    'data-webgl-reason',
    'needs a mouse or trackpad',
  );
});

test('the lens study draws over its image', async ({ page, errors }) => {
  await page.goto('/playground/');
  const frame = page.locator('.lab-lens');
  await frame.scrollIntoViewIfNeeded();
  await expect(frame.locator(lens)).toHaveAttribute('data-webgl-state', 'running', {
    timeout: 15_000,
  });
  await expect(frame.locator('.artwork')).toBeHidden();
  await frame.hover();
  expect(errors).toEqual([]);
});

test('three.js is only requested on pages with a scene', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  await page.goto('/peguinandwhale/');
  await page.waitForLoadState('networkidle');
  expect(scripts.filter((url) => url.includes('three'))).toEqual([]);
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('scenes stay off and the HTML shows', async ({ page }) => {
    await page.goto('/');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'off');
    await expect(host).toHaveAttribute('data-webgl-reason', 'prefers-reduced-motion');
    await page.goto('/playground/');
    await expect(page.locator(lens)).toHaveAttribute('data-webgl-state', 'off');
    await expect(page.locator('.lab-lens .artwork')).toBeVisible();
  });
});
