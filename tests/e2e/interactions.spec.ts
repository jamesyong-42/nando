import { expect, test } from './fixtures';

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'mouse and hover interactions');

  test('hovering a featured card shows its title across the viewport', async ({ page }) => {
    await page.goto('/home/');
    const card = page.locator('.project-card[data-overlay]').first();
    const title = await card.getAttribute('data-overlay');
    await card.hover();
    await expect(page.locator('.hover-title')).toHaveClass(/visible/);
    await expect(page.locator('.hover-title')).toHaveText(title ?? '');
  });

  test('the footer’s Projects link opens the project index', async ({ page }) => {
    await page.goto('/home/#project-index');
    await expect(page.locator('#project-index details')).toHaveAttribute('open', '');
  });

  test('scrolling into the gallery fades the opening spread', async ({ page }) => {
    await page.goto('/');
    await page.mouse.wheel(0, 700);
    await expect
      .poll(() =>
        page.locator('.intro-hero').evaluate((hero) => hero.style.getPropertyValue('--intro-fade')),
      )
      .toMatch(/^0\.\d+$/);
  });

  test('scrolling moves parallax cards', async ({ page }) => {
    await page.goto('/home/');
    const card = page.locator('.project-card[data-motion]').first();
    await page.mouse.wheel(0, 1500);
    await expect
      .poll(() => card.evaluate((element) => element.style.getPropertyValue('--move-y')))
      .toMatch(/^-\d/);
  });

  test('the custom cursor replaces the pointer', async ({ page }) => {
    await page.goto('/home/');
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    await expect(page.locator('html')).toHaveClass(/has-cursor/);
    await expect(page.locator('.cursor-trail')).toHaveCount(1);
  });

  test('generative sound can be switched on', async ({ page }) => {
    await page.goto('/');
    const toggle = page.locator('.sound-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle.locator('[data-sound-state]')).toHaveText('On');
    await expect(page.locator('.sound-indicator')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a slideshow steps forward and pauses', async ({ page }) => {
    await page.goto('/moonments/');
    const slides = page.locator('[data-slides]').first();
    await slides.scrollIntoViewIfNeeded();
    await slides.locator('[data-next]').click();
    await expect(slides.locator('.slide:not([hidden]) img')).toHaveAttribute('alt', /, 2 of \d+$/);
    await expect(slides.locator('[data-pause]')).toHaveText('Play');
  });

  test('the draggable category label can be nudged with the keyboard', async ({ page }) => {
    await page.goto('/peguinandwhale/');
    const label = page.locator('.draggable-label');
    await label.focus();
    await page.keyboard.press('ArrowRight');
    await expect(label).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 12, 0)');
  });

  test('a Vimeo film opens in place and falls back to a link when Vimeo is unreachable', async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto('/showroomonice/');
    const film = page.locator('[data-film]').first();
    await film.scrollIntoViewIfNeeded();
    await film.locator('.film-poster').click();
    await expect(film.locator('iframe')).toHaveCount(1);
    await page.clock.fastForward(8_000);
    await expect(film).toHaveClass(/film-unavailable/);
    await expect(film.locator('.play-icon')).toHaveText('Watch on Vimeo');
  });

  test('a fresh scroll at the end of a case study opens the next one', async ({ page }) => {
    // Without the wash, whose runway replaces this gesture (see webgl.spec.ts).
    await page.goto('/peguinandwhale/?wash=none');
    const next = await page.locator('.neighbors a[rel="next"]').getAttribute('href');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(400); // the gesture must start after a 250 ms pause
    await page.mouse.wheel(0, 200);
    await page.waitForURL((url) => url.pathname === next);
  });
});

test('card media drifts inside its frame as the page scrolls', async ({ page }) => {
  await page.goto('/home/');
  const card = page.locator('.project-card:not(.desktop-only)').first();
  // `--inner-shift` is "0 <percent of the frame height>%".
  const inner = () =>
    card.evaluate(
      (element) =>
        Number.parseFloat(element.style.getPropertyValue('--inner-shift').split(' ')[1] ?? '') /
        100,
    );
  await expect.poll(inner).not.toBeNaN();
  const before = await inner();

  // The card moves up the screen; its media lags behind, so it moves down in the frame.
  await page.evaluate(() => scrollBy(0, 240));
  await expect.poll(inner).toBeGreaterThan(before);
  const fit = await card.evaluate((element) => {
    const frame = element.querySelector('.clip')?.getBoundingClientRect();
    const media = element.querySelector('.clip > .artwork')?.getBoundingClientRect();
    if (!frame || !media) return undefined;
    return {
      // Positive if the media leaves a gap anywhere inside its frame.
      gap: Math.max(media.top - frame.top, frame.bottom - media.bottom),
      offset: ((media.top + media.bottom) / 2 - (frame.top + frame.bottom) / 2) / frame.height,
    };
  });
  expect(fit?.gap).toBeLessThanOrEqual(0);
  expect(fit?.offset).toBeCloseTo(await inner(), 3);
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch layout');

  test('no custom cursor is drawn on touch screens', async ({ page }) => {
    await page.goto('/home/');
    await expect(page.locator('.cursor-trail')).toHaveCount(0);
  });

  test('phone canvases show their rotated heading instead of the desktop one', async ({ page }) => {
    await page.goto('/devildetails/');
    // The heading wrapper has no height of its own; its children are absolutely positioned.
    await expect(page.locator('.phone-heading h1')).toBeVisible();
    await expect(page.locator('.case-header.desktop-only')).toBeHidden();
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing moves: no cursor, no autoplay, no parallax, no tilt', async ({ page }) => {
    await page.goto('/home/');
    await page.mouse.move(400, 300);
    await page.mouse.wheel(0, 1500);
    await expect(page.locator('.cursor-trail')).toHaveCount(0);
    // The pointer is on the first card, which stays flat.
    await expect(page.locator('.project-card[data-tilt]')).toHaveCount(0);
    const card = page.locator('.project-card[data-motion]').first();
    expect(await card.evaluate((element) => element.style.getPropertyValue('--move-y'))).toBe('');
    expect(await card.evaluate((element) => element.style.getPropertyValue('--inner-shift'))).toBe(
      '',
    );
    const playing = await page.evaluate(() =>
      [...document.querySelectorAll('video')].some((video) => !video.paused),
    );
    expect(playing).toBe(false);
  });
});
