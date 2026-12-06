import { expect, test } from './fixtures';

const strings = '[data-webgl-scene="intro-strings"]';
const lens = '[data-webgl-scene="lens-frame"]';
const cards = '[data-webgl-scene="media-cards"]';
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
    // At rest the HTML rules show; the strings take over only while they move.
    await expect(page.locator(rule)).toBeVisible();

    await page.mouse.move(300, 40);
    await page.mouse.move(330, 220, { steps: 12 });
    await expect(host).toHaveAttribute('data-webgl-active', '');
    await expect(page.locator(rule)).toBeHidden();
    // The strings settle, the rules return and the render loop goes back to sleep.
    await expect(host).not.toHaveAttribute('data-webgl-active', { timeout: 12_000 });
    await expect(page.locator(rule)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('at rest the canvas is clear: the page is exactly its HTML', async ({ page }) => {
    await page.goto('/?webgl=off');
    const box = await page.locator(rule).boundingBox();
    if (!box) throw new Error('The first rule is not visible');
    // A band around the first rule, left of the lettering: only paper and the rule.
    const clip = { x: 0, y: Math.floor(box.y) - 4, width: 400, height: 10 };
    const html = await page.screenshot({ clip });

    await page.goto('/');
    await expect(page.locator(strings)).toHaveAttribute('data-webgl-state', 'running', {
      timeout: 15_000,
    });
    const webgl = await page.screenshot({ clip });
    expect(webgl.equals(html), 'the band differs from the page without WebGL').toBe(true);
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

test('the lens study draws only the lens, over its image', async ({ page, errors }) => {
  await page.goto('/playground/');
  const frame = page.locator('.lab-lens');
  await frame.scrollIntoViewIfNeeded();
  const host = frame.locator(lens);
  await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
  // The image never hides: the canvas draws the lens and nothing else.
  await expect(frame.locator('.artwork')).toBeVisible();
  await frame.hover();
  await expect(host).toHaveAttribute('data-webgl-active', '');
  await page.mouse.move(5, 5);
  await expect(host).not.toHaveAttribute('data-webgl-active', { timeout: 5_000 });
  expect(errors).toEqual([]);
});

test('the card shader runs only with WebGPU and a mouse; at rest the cards are plain HTML', async ({
  page,
  isMobile,
  errors,
}) => {
  await page.goto('/home/');
  const host = page.locator(cards);
  await expect(host).toHaveAttribute('data-webgl-state', /^(off|running)$/, { timeout: 15_000 });
  if (isMobile) {
    await expect(host).toHaveAttribute('data-webgl-reason', 'needs a mouse or trackpad');
  } else if ((await host.getAttribute('data-webgl-state')) === 'off') {
    // Headless Chromium has no WebGPU adapter, and one renderer cannot draw into a
    // canvas per card without it.
    await expect(host).toHaveAttribute('data-webgl-reason', 'needs WebGPU');
  }
  // With or without the shader, nothing covers a card while the page is still.
  await expect(host).not.toHaveAttribute('data-webgl-active');
  await expect(page.locator('.webgl-surface:visible')).toHaveCount(0);
  await expect(page.locator('.project-card .clip .artwork').first()).toBeVisible();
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
