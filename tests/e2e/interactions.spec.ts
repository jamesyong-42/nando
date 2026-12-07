import { expect, settleAnimations, test } from './fixtures';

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
    await page.mouse.wheel(0, 30);
    await expect
      .poll(() =>
        page
          .locator('.intro-pin[data-pin="type"]')
          .evaluate((pin) => pin.style.getPropertyValue('--fade')),
      )
      .toMatch(/^0\.\d+$/);
  });

  test('the spread’s texts fade where they stand, and its signature grows through the window', async ({
    page,
  }) => {
    await page.goto('/');
    const top = (selector: string) =>
      page.locator(selector).evaluate((element) => element.getBoundingClientRect().top);
    const fade = (pin: string) =>
      page
        .locator(`.intro-pin[data-pin="${pin}"]`)
        .evaluate((element) => Number(getComputedStyle(element).opacity));
    const signature = page.locator('.intro-signature img');
    const width = () => signature.evaluate((element) => element.getBoundingClientRect().width);
    const texts = ['.creative-first', '.intro-statement', '.intro-scroll'];
    // Once the signature has been set down: it comes in smaller than it is.
    await settleAnimations(page);
    const before = await Promise.all(texts.map(top));
    const small = await width();

    // A little way on: the lettering is going, and nothing has moved in the window.
    await page.evaluate(() => window.scrollTo(0, 45));
    await expect.poll(() => fade('type')).toBeLessThan(0.6);
    expect(await fade('type')).toBeGreaterThan(0);
    for (const [index, selector] of texts.entries()) {
      expect(Math.abs((await top(selector)) - (before[index] ?? 0))).toBeLessThan(1);
    }
    expect(await width()).toBeGreaterThan(small * 4);

    // Further: the texts are gone and scroll on with the page; the signature is forty
    // times its size and gone too.
    await page.evaluate(() => window.scrollTo(0, 400));
    for (const pin of ['type', 'copy', 'label']) await expect.poll(() => fade(pin)).toBe(0);
    expect(await top('.creative-first')).toBeLessThan((before[0] ?? 0) - 200);
    expect((await width()) / small).toBeCloseTo(40, 0);
    await expect(signature).toHaveCSS('opacity', '0');

    // And back: all as it was.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => fade('type')).toBe(1);
    await expect.poll(() => width()).toBeCloseTo(small, 0);
    expect(await Promise.all(texts.map(top))).toEqual(before);
  });

  test('with reduced motion the spread scrolls away as it is', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const lettering = page.locator('.creative-first');
    const before = await lettering.evaluate((element) => element.getBoundingClientRect().top);
    await page.evaluate(() => window.scrollTo(0, 45));
    await expect
      .poll(() => lettering.evaluate((element) => element.getBoundingClientRect().top))
      .toBeCloseTo(before - 45, 0);
    await expect(page.locator('.intro-pin[data-pin="type"]')).toHaveCSS('opacity', '1');
    await expect(page.locator('.intro-hero')).not.toHaveAttribute('data-pinned');
  });

  test('the signature is a picture, not a link', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.intro-signature img')).toBeVisible();
    await expect(page.locator('a.intro-signature, .intro-signature a')).toHaveCount(0);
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

test('on a phone the spread leaves slowly, and nothing is held', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phones only');
  await page.goto('/');
  const hero = page.locator('.intro-hero');
  await page.evaluate(() => window.scrollTo(0, 120));
  // The page moves under the lettering as usual…
  await expect(hero).not.toHaveAttribute('data-pinned');
  // …which has only begun to fade after a scroll that would have taken it away on a desktop.
  await expect
    .poll(() =>
      page
        .locator('.intro-pin[data-pin="type"]')
        .evaluate((pin) => Number(getComputedStyle(pin).opacity)),
    )
    .toBeGreaterThan(0.8);
  await expect(page.locator('.intro-pin[data-pin="type"]')).not.toHaveCSS('opacity', '1');
});
