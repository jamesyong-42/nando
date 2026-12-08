import type { Page } from '@playwright/test';
import { expect, settleAnimations, test } from './fixtures';

/** The schoolbook heart, clockwise from its cleft: `turn` runs from 0 to 1 round it. */
function heartOutline(turn: number) {
  const t = 2 * Math.PI * turn;
  return {
    x: Math.sin(t) ** 3,
    y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16,
  };
}

function circleOutline(turn: number) {
  return { x: Math.cos(2 * Math.PI * turn), y: Math.sin(2 * Math.PI * turn) };
}

/** Draws an outline with the mouse, once round and a little past its start. */
async function drawWithMouse(
  page: Page,
  outline: (turn: number) => { x: number; y: number },
  at: { x: number; y: number; size: number },
) {
  await page.mouse.move(at.x - 200, at.y + 150);
  for (let step = 0; step <= 84; step++) {
    const point = outline(step / 80);
    await page.mouse.move(at.x + at.size * point.x, at.y + at.size * point.y);
  }
}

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
    const texts = ['.creative-first', '.intro-statement'];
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
    for (const pin of ['type', 'copy']) await expect.poll(() => fade(pin)).toBe(0);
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

  test('a heart drawn with the cursor is answered, and the cursor keeps it', async ({
    page,
    errors,
  }) => {
    await page.goto('/contact/?webgl=off');
    await drawWithMouse(page, heartOutline, { x: 420, y: 420, size: 110 });
    const words = page.locator('.heart-message');
    await expect(words).toHaveAttribute('data-said', 'in');
    await expect(words).toHaveAttribute('aria-hidden', 'true');
    await expect(words.locator('.sr-only')).toHaveText('I LUV U 2!');
    // They stand on ink, not on the page's text: the flood reaches the window's corners.
    const corner = () =>
      page.evaluate(() => {
        const canvas = document.querySelector<HTMLCanvasElement>('.cursor-heart');
        const pixel = canvas?.getContext('2d')?.getImageData(4, canvas.height - 4, 1, 1).data;
        return pixel ? [...pixel] : [];
      });
    await expect.poll(corner).toEqual([0, 30, 255, 235]);
    // The heart goes to the pointer: the cursor wears it in place of its dot.
    const worn = page.locator('.cursor-ring.has-heart .cursor-kept path');
    await expect(worn).toHaveAttribute('d', /^M\d+ \d+(L\d+ \d+)+Z$/);
    // The words leave again, and nothing of them is left to find.
    await expect(words).toBeHidden();
    await expect(words).not.toHaveAttribute('data-said');
    expect(await corner()).toEqual([0, 0, 0, 0]);
    // The heart is kept for the visit.
    const outline = await worn.getAttribute('d');
    await page.goto('/home/?webgl=off');
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    await expect(page.locator('.cursor-kept path')).toHaveAttribute('d', outline ?? '');
    expect(errors).toEqual([]);
  });

  test('a circle drawn with the cursor is not a heart', async ({ page }) => {
    await page.goto('/contact/?webgl=off&heart=debug');
    // What watches the pen is loaded at the mouse's first movement.
    await page.mouse.move(200, 600);
    const readout = page.locator('.heart-debug pre');
    await expect(readout).toContainText('no loop closed yet');
    await drawWithMouse(page, circleOutline, { x: 420, y: 420, size: 110 });
    await expect(readout).toContainText('no: cleft');
    await expect(page.locator('.heart-message')).toHaveCount(0);
    await expect(page.locator('.cursor-kept')).toHaveCount(0);
  });

  test('?heart=debug says how a loop was judged, and collects drawings', async ({ page }) => {
    await page.goto('/contact/?webgl=off&heart=debug');
    const readout = page.locator('.heart-debug pre');
    await drawWithMouse(page, heartOutline, { x: 420, y: 420, size: 110 });
    await expect(readout).toContainText('HEART');
    await page.keyboard.press('h');
    await expect(readout).toContainText('hearts 1 · others 0');
    await expect(readout).toContainText('kept as a heart (was recognised)');
    await page.keyboard.press('z');
    await expect(readout).toContainText('hearts 0 · others 0');
  });

  test('generative sound can be switched on', async ({ page }) => {
    await page.goto('/');
    const toggle = page.locator('.sound-toggle');
    const indicator = page.locator('.sound-indicator');
    // The button at the top of the page says a change in words, for a moment: noted as
    // it happens, since the moment may be over before this test looks.
    await indicator.evaluate((button) => {
      new MutationObserver(() => {
        if ('said' in button.dataset) button.dataset.wasSaid = '';
      }).observe(button, { attributes: true, attributeFilter: ['data-said'] });
    });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle.locator('[data-sound-state]')).toHaveText('On');
    await expect(toggle).toHaveAccessibleName('Sound: On');
    // The pill is the original's: white under the pointer, and acid while the sound is on.
    await expect(toggle).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.mouse.move(400, 300);
    await expect(toggle).toHaveCSS('background-color', 'rgb(226, 255, 59)');
    await expect(indicator).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-audio', /^(on|playing)$/);
    await expect(indicator).toHaveAttribute('data-was-said', '');
    await expect(indicator).not.toHaveAttribute('data-said');
  });

  test('the sound stays on from page to page, until it is turned off', async ({ page }) => {
    await page.goto('/peguinandwhale/');
    const indicator = page.locator('.sound-indicator');
    await expect(indicator).toHaveAttribute('aria-pressed', 'false');
    await indicator.click();
    await expect(indicator).toHaveAttribute('aria-pressed', 'true');

    await page.locator('.site-nav a', { hasText: 'Contact' }).click();
    await page.waitForURL('**/contact/');
    await expect(indicator).toHaveAttribute('aria-pressed', 'true');
    await expect(indicator.locator('[data-sound-state]')).toHaveText('On');
    await expect(page.locator('html')).toHaveAttribute('data-audio', /^(on|playing)$/);

    await indicator.click();
    await expect(indicator).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('html')).not.toHaveAttribute('data-audio');
    await page.goto('/home/');
    await expect(indicator).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('html')).not.toHaveAttribute('data-audio');
  });

  test('the dots at the top of the page stand up as bars under the pointer, with their words', async ({
    page,
  }) => {
    await page.goto('/peguinandwhale/');
    const indicator = page.locator('.sound-indicator');
    const bar = indicator.locator('.sound-bars i').first();
    const label = indicator.locator('.sound-label');
    await settleAnimations(page);
    const shows = () => bar.evaluate((element) => getComputedStyle(element).clipPath);
    await expect(indicator.locator('.sound-bars i')).toHaveCount(3);
    const stub = await shows();
    await expect(label).toHaveCSS('opacity', '0');
    await indicator.hover();
    await expect(label).toHaveCSS('opacity', '1');
    await expect.poll(shows).not.toBe(stub);
    // The words are still the button's name.
    await expect(indicator).toHaveAccessibleName('Sound: Off');
  });

  test('a link’s lettering swells under the pointer, and lies exactly where it lay after', async ({
    page,
  }) => {
    await page.goto('/peguinandwhale/');
    const link = page.locator('.site-nav a', { hasText: 'More Work' });
    /** Where each letter of the link's text lies, before anything is done to it. */
    const before = await link.evaluate((element) => {
      const text = [...element.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const range = document.createRange();
      const boxes: { left: number; top: number; width: number }[] = [];
      const letters = text?.textContent ?? '';
      for (let index = 0; text && index < letters.length; index++) {
        if (letters.charAt(index).trim() === '') continue;
        range.setStart(text, index);
        range.setEnd(text, index + 1);
        const { left, top, width } = range.getBoundingClientRect();
        boxes.push({ left, top, width });
      }
      return boxes;
    });
    expect(before).toHaveLength('MoreWork'.length);
    await expect(link.locator('.jelly-letter')).toHaveCount(0);

    await link.hover();
    await expect(link).toHaveAttribute('data-hot', '');
    const letters = link.locator('.jelly-letter');
    await expect(letters).toHaveCount(before.length);
    await expect(link).toHaveAccessibleName('More Work');
    // A rule under it says it is a link, drawn while the pointer is on it.
    const rule = page.locator('.jelly-rules path');
    await expect(rule).toHaveAttribute('data-rule', 'in');
    await expect(rule).toHaveCSS('stroke-dashoffset', '0px');
    expect(await rule.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+L/);
    // The letter under the pointer has grown and put on weight; the script moves it.
    const first = await letters.first().boundingBox();
    await page.mouse.move(
      (first?.x ?? 0) + (first?.width ?? 0) / 2,
      (first?.y ?? 0) + (first?.height ?? 0) / 2,
      { steps: 4 },
    );
    const largest = () =>
      letters.evaluateAll((elements) =>
        Math.max(
          ...elements.map((element) => new DOMMatrix(getComputedStyle(element).transform).a),
        ),
      );
    await expect.poll(largest).toBeGreaterThan(1.15);
    expect(
      await letters.evaluateAll((elements) =>
        Math.max(
          ...elements.map((element) =>
            Number.parseFloat(getComputedStyle(element).webkitTextStrokeWidth),
          ),
        ),
      ),
    ).toBeGreaterThan(0.1);

    await page.mouse.move(700, 500);
    await expect(link).not.toHaveAttribute('data-hot');
    await expect(rule).toHaveAttribute('data-rule', 'out');
    // …and they come to rest with nothing done to them.
    await expect
      .poll(() =>
        letters.evaluateAll((elements) => elements.every((element) => !element.style.transform)),
      )
      .toBe(true);
    const after = await letters.evaluateAll((elements) =>
      elements.map((element) => {
        const { left, width } = element.getBoundingClientRect();
        return { left, width };
      }),
    );
    for (const [index, box] of after.entries()) {
      // To a layout unit, a 64th of a pixel. (A letter's own box is reported a unit wide.)
      expect(Math.abs(box.left - (before[index]?.left ?? 0))).toBeLessThan(0.02);
      expect(Math.abs(box.width - (before[index]?.width ?? 0))).toBeLessThan(0.02);
    }
  });

  test('the link to the page that is open is left alone', async ({ page }) => {
    await page.goto('/contact/');
    const link = page.locator('.site-nav a[aria-current]');
    await link.hover();
    await expect(page.locator('.site-nav a', { hasText: 'More Work' })).not.toHaveAttribute(
      'data-hot',
    );
    await expect(link).not.toHaveAttribute('data-hot');
    await expect(link.locator('.jelly-letter')).toHaveCount(0);
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
  });

  test('with reduced motion a link keeps its plain underline', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/peguinandwhale/');
    const link = page.locator('.site-nav a', { hasText: 'More Work' });
    await link.hover();
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
    await expect(link.locator('.jelly-letter')).toHaveCount(0);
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

test.describe('the scroll cue', () => {
  test.use({ cue: true });

  test('shows on a page with somewhere to scroll to, and goes at the first scroll', async ({
    page,
  }) => {
    await page.goto('/peguinandwhale/');
    const cue = page.locator('.scroll-cue');
    await expect(cue).toHaveAttribute('aria-hidden', 'true');
    await expect(cue).toHaveCSS('pointer-events', 'none');
    await expect(cue).toBeHidden();
    // A moment after the page has opened.
    await expect(cue).toHaveAttribute('data-show', '', { timeout: 6000 });
    await expect(cue).toBeVisible();
    // It lies in the middle of the window's foot.
    const box = await cue.boundingBox();
    const size = page.viewportSize();
    expect(Math.abs((box?.x ?? 0) + (box?.width ?? 0) / 2 - (size?.width ?? 0) / 2)).toBeLessThan(
      (size?.width ?? 0) * 0.02,
    );
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(size?.height ?? 0);
    expect(box?.y ?? 0).toBeGreaterThan((size?.height ?? 0) * 0.85);

    await page.evaluate(() => window.scrollBy(0, 120));
    await expect(cue).not.toHaveAttribute('data-show');
    await expect(cue).toBeHidden();
    // And back, once the page has rested for a while.
    await expect(cue).toHaveAttribute('data-show', '', { timeout: 8000 });
  });

  test('rests at the foot of a page', async ({ page }) => {
    await page.goto('/peguinandwhale/');
    const cue = page.locator('.scroll-cue');
    await page.evaluate(() =>
      document.querySelector('.page-footer')?.scrollIntoView({ block: 'end' }),
    );
    // Longer than it ever waits.
    await page.waitForTimeout(3800);
    await expect(cue).not.toHaveAttribute('data-show');
    await expect(cue).toBeHidden();
  });

  test('can be turned off with ?cue=off, for the visit', async ({ page }) => {
    await page.goto('/peguinandwhale/?cue=off');
    await page.waitForTimeout(2400);
    await expect(page.locator('.scroll-cue')).not.toHaveAttribute('data-show');
    await page.goto('/visitcalifornia/');
    await page.waitForTimeout(2400);
    await expect(page.locator('.scroll-cue')).not.toHaveAttribute('data-show');
  });
});
