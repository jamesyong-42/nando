import type { Page } from '@playwright/test';
import { expect, serveStandInImages, test } from './fixtures';

const strings = '[data-webgl-scene="intro-strings"]';
const lens = '[data-webgl-scene="lens-frame"]';
const cards = '[data-webgl-scene="media-cards"]';
const titles = '[data-webgl-scene="titles"]';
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
  await serveStandInImages(page);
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

test.describe('the featured cards', () => {
  const host = (page: Page) => page.locator(cards);
  const showing = (page: Page) => page.locator('.webgl-surface.showing');
  /** A card that is on screen when the page opens, below the navigation. */
  const firstCard = (page: Page) => page.locator('.project-card').first();

  test.beforeEach(async ({ page }) => {
    await serveStandInImages(page);
  });

  test("touch screens keep the page's own pictures", async ({ page, isMobile, errors }) => {
    test.skip(!isMobile, 'touch screens only');
    await page.goto('/home/');
    await expect(host(page)).toHaveAttribute('data-webgl-reason', 'needs a mouse or trackpad');
    await expect(page.locator('.webgl-surface')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'the card effects need a mouse or trackpad');

    async function open(page: Page, query = '') {
      await page.goto(`/home/${query}`);
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).toHaveAttribute('data-webgl-backend', /^(webgpu|webgl2)$/);
    }

    /** Moves the pointer across a card for about a quarter of a second. */
    async function sweep(page: Page, query: string) {
      await open(page, query);
      const box = await firstCard(page).boundingBox();
      if (!box) throw new Error('The first card is not on screen');
      for (let step = 0; step <= 20; step++) {
        await page.mouse.move(box.x + 80 + step * 14, box.y + 120 + step * 7);
        await page.waitForTimeout(10);
      }
    }

    test('at rest the cards are plain HTML; their canvases draw while the page scrolls', async ({
      page,
      errors,
    }) => {
      await open(page);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      await expect(showing(page)).toHaveCount(0);
      await expect(page.locator('.project-card .clip .artwork').first()).toBeVisible();

      // Scroll steadily for a second, as a wheel or trackpad would.
      await page.evaluate(() => {
        let last = performance.now();
        const end = last + 1000;
        const tick = (now: number) => {
          scrollBy(0, (now - last) * 0.9);
          last = now;
          if (now < end) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await expect(showing(page).first()).toBeVisible();
      // The scroll speed swings to rest, and the page's own pictures show again.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 8_000 });
      await expect(showing(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('a card leans under the pointer, and its canvas adds the light', async ({
      page,
      errors,
    }) => {
      await open(page);
      const card = firstCard(page);
      const frame = card.locator('.clip');
      const transform = () => frame.evaluate((element) => getComputedStyle(element).transform);
      expect(await transform()).toBe('none');

      await card.hover({ position: { x: 330, y: 150 } });
      await expect(card).toHaveAttribute('data-tilt', '');
      await expect.poll(transform).toMatch(/^matrix3d\(/);
      await expect(card.locator('.webgl-surface')).toHaveClass(/showing/);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');

      await page.mouse.move(5, 5);
      await expect(card).not.toHaveAttribute('data-tilt', { timeout: 8_000 });
      expect(await transform()).toBe('none');
      await expect(showing(page)).toHaveCount(0);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(errors).toEqual([]);
    });

    for (const effect of ['drag', 'ripple', 'strum']) {
      test(`?hover=${effect}: the picture answers the pointer, then comes to rest`, async ({
        page,
        errors,
      }) => {
        await sweep(page, `?hover=${effect}`);
        const card = firstCard(page);
        await expect(card.locator('.webgl-surface')).toHaveClass(/showing/);
        // Only the effects that were asked for run.
        await expect(card).not.toHaveAttribute('data-tilt');

        await page.mouse.move(5, 5);
        await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
        await expect(host(page)).not.toHaveAttribute('data-webgl-active');
        expect(errors).toEqual([]);
      });
    }

    test('?hover=none leaves the cards alone under the pointer', async ({ page, errors }) => {
      await sweep(page, '?hover=none');
      await expect(firstCard(page)).not.toHaveAttribute('data-tilt');
      await expect(showing(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('?webgl=2 runs the cards on the WebGL 2 backend', async ({ page, errors }) => {
      await sweep(page, '?webgl=2&hover=tilt,ripple');
      await expect(host(page)).toHaveAttribute('data-webgl-backend', 'webgl2');
      await expect(firstCard(page).locator('.webgl-surface')).toHaveClass(/showing/);
      expect(errors).toEqual([]);
    });
  });
});

test.describe('the titles', () => {
  const host = (page: Page) => page.locator(titles);

  test.beforeEach(async ({ page }) => {
    await serveStandInImages(page);
  });

  test('touch screens keep the HTML headings', async ({ page, isMobile, errors }) => {
    test.skip(!isMobile, 'touch screens only');
    await page.goto('/visitcalifornia/');
    await expect(host(page)).toHaveAttribute('data-webgl-reason', 'needs a mouse or trackpad');
    await expect(host(page).locator('canvas')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'the title effects need a mouse or trackpad');

    async function open(page: Page, path: string) {
      await page.goto(path);
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).toHaveAttribute('data-webgl-backend', /^(webgpu|webgl2)$/);
    }

    /** Puts the pointer on the first featured card, which brings up its title. */
    async function hoverCard(page: Page) {
      const box = await page.locator('.project-card').first().boundingBox();
      if (!box) throw new Error('The first card is not on screen');
      await page.mouse.move(box.x + box.width / 2, box.y + 150);
      await expect(page.locator('.hover-title')).toHaveClass(/visible/);
    }

    test('the home hover title is drawn by the canvas while it is up', async ({ page, errors }) => {
      await open(page, '/home/');
      const title = page.locator('.hover-title');
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');

      await hoverCard(page);
      // The canvas takes over at once and draws the title in; the HTML title is hidden.
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await expect(title).toBeHidden();
      await expect(title).not.toBeEmpty();

      // Off the card the title leaves, and the canvas goes clear and hidden again.
      await page.mouse.move(2, 300);
      await expect(title).not.toHaveClass(/visible/);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 5_000 });
      await expect(host(page).locator('canvas')).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('?title=none fades the hover title in and hands it back to HTML', async ({
      page,
      errors,
    }) => {
      await open(page, '/home/?title=none');
      await hoverCard(page);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 5_000 });
      await expect(page.locator('.hover-title')).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('a title with a character the font atlas lacks stays HTML', async ({ page, errors }) => {
      await open(page, '/home/');
      await page
        .locator('.project-card')
        .first()
        .evaluate((card) => card.setAttribute('data-overlay', 'Plain → HTML'));
      await hoverCard(page);
      await expect(page.locator('.hover-title')).toBeVisible();
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(errors).toEqual([]);
    });

    test('a case-study heading is plain HTML until the pointer comes near', async ({
      page,
      errors,
    }) => {
      // The upper part of the first line: below it the awards line scrolls across.
      const clipOf = async () => {
        const box = await page.locator('.case-header h1').boundingBox();
        if (!box) throw new Error('The heading is not on screen');
        return { x: box.x, y: box.y, width: box.width, height: Math.round(box.height / 5) };
      };
      await page.goto('/visitcalifornia/?webgl=off');
      const html = await page.screenshot({ clip: await clipOf() });

      await open(page, '/visitcalifornia/');
      const heading = page.locator('.case-header h1');
      const clip = await clipOf();
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(await page.screenshot({ clip })).toEqual(html);

      // On the lettering: the canvas draws the heading, opened up around the pointer.
      // Below the clip, so that the page's own cursor and its trail stay out of it.
      const y = clip.y + clip.height + 40;
      await page.mouse.move(clip.x + clip.width / 3, y);
      await page.mouse.move(clip.x + clip.width / 2, y, { steps: 5 });
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await expect(heading).toBeHidden();
      await expect(host(page).locator('canvas')).toBeVisible();
      expect(await page.screenshot({ clip })).not.toEqual(html);

      // Away from it the letters close and the HTML heading is back, pixel for pixel.
      await page.mouse.move(4, 700);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 8_000 });
      await expect(heading).toBeVisible();
      expect(await page.screenshot({ clip })).toEqual(html);
      expect(errors).toEqual([]);
    });
  });
});

test('three.js is only requested on pages with a scene', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  await page.goto('/contact/');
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
