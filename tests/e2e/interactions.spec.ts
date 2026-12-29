import type { Page } from '@playwright/test';
import { titleLines } from '../../src/lib/phone-heading';
import { projectFile, slugsInOrder } from '../routes';
import { expect, holdStill, settleAnimations, test } from './fixtures';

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
  // The cursor's script is loaded once the page has started.
  await expect(page.locator('.cursor-trail')).toHaveCount(1);
  await page.mouse.move(at.x - 200, at.y + 150);
  for (let step = 0; step <= 84; step++) {
    const point = outline(step / 80);
    await page.mouse.move(at.x + at.size * point.x, at.y + at.size * point.y);
  }
}

/** How visible one of the opening spread's texts is: its lettering, or its statement. */
const fadeOf = (page: Page, pin: 'type' | 'copy') =>
  page
    .locator(`.intro-pin[data-pin="${pin}"]`)
    .evaluate((element) => Number(getComputedStyle(element).opacity));
const topOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => element.getBoundingClientRect().top);
/** How far the page scrolls with that text held where it stands, in CSS pixels. */
const holdOf = (page: Page, pin: 'type' | 'copy') =>
  page
    .locator(`.intro-pin[data-pin="${pin}"]`)
    .evaluate((element) => Number.parseFloat(getComputedStyle(element).getPropertyValue('--hold')));
const scrollTo = (page: Page, top: number) => page.evaluate((y) => window.scrollTo(0, y), top);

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

  test('a link to the project index opens it', async ({ page }) => {
    await page.goto('/home/#project-index');
    await expect(page.locator('#project-index details')).toHaveAttribute('open', '');
  });

  test('scrolling into the gallery fades the opening spread', async ({ page }) => {
    await page.goto('/');
    await page.mouse.wheel(0, 30);
    // The statement is the first to go; the lettering waits for the cards.
    await expect.poll(() => fadeOf(page, 'copy')).toBeLessThan(1);
    expect(await fadeOf(page, 'copy')).toBeGreaterThan(0);
    expect(await fadeOf(page, 'type')).toBe(1);
  });

  for (const [width, height] of [
    [1728, 878],
    [1440, 900],
    [1280, 720],
    [1200, 1600],
    [1900, 800],
  ] as const) {
    test(`the cards pass over the lettering, never over the statement (${width} × ${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/?webgl=off');
      await settleAnimations(page);
      const card = '.project-card .card-surface';
      const foot = (selector: string) =>
        page.locator(selector).evaluate((element) => element.getBoundingClientRect().bottom);
      // Nothing lies over the spread before the first scroll…
      const start = await topOf(page, card);
      expect(start).toBeGreaterThan(await foot('.intro-statement'));
      // …and the first card comes in with the first of it.
      expect(start - Math.max(height, await foot('.creative-second'))).toBeLessThan(height * 0.1);

      // The statement is gone while the card is still below it.
      await scrollTo(page, Math.ceil(await holdOf(page, 'copy')));
      await expect.poll(() => fadeOf(page, 'copy')).toBeLessThan(0.01);
      expect(await topOf(page, card)).toBeGreaterThan(await foot('.intro-statement'));
      expect(await fadeOf(page, 'type')).toBe(1);

      // The card half over the lettering: it lies in front, and takes the pointer. The
      // lettering stands where it stood, and can still be read.
      const box = await page.locator('.creative-second').boundingBox();
      if (!box) throw new Error('The lettering is not on screen');
      const middle = box.y + box.height / 2;
      const stood = await topOf(page, '.creative-second');
      // (A card travels a little faster than the page: come nearer until it is there.)
      await expect(async () => {
        const left = (await topOf(page, card)) - middle;
        await page.evaluate((by) => window.scrollBy(0, by), Math.round(left));
        expect(Math.abs(left)).toBeLessThan(10);
      }).toPass();
      expect(await fadeOf(page, 'type')).toBeGreaterThan(0.3);
      expect(Math.abs((await topOf(page, '.creative-second')) - stood)).toBeLessThan(1);
      const inFront = await page
        .locator(card)
        .first()
        .evaluate((element) => {
          const { left, top, width } = element.getBoundingClientRect();
          return element.contains(document.elementFromPoint(left + width / 2, top + 40));
        });
      expect(inFront).toBe(true);

      // Its title has the lettering's colour: the lettering steps back while it is up.
      const over = await page.locator(card).first().boundingBox();
      if (!over) throw new Error('The card is not on screen');
      const whole = await fadeOf(page, 'type');
      await page.mouse.move(over.x + over.width / 2, over.y + 60);
      await expect(page.locator('.hover-title')).toHaveClass(/visible/);
      await expect.poll(() => fadeOf(page, 'type')).toBeLessThan(whole * 0.2);
      await page.mouse.move(width / 2, 10);
      await expect.poll(() => fadeOf(page, 'type')).toBeCloseTo(whole, 2);
    });
  }

  test('the spread’s texts and its signature leave where they stand, one after another', async ({
    page,
  }) => {
    await page.goto('/');
    const top = (selector: string) => topOf(page, selector);
    const fade = (pin: 'type' | 'copy') => fadeOf(page, pin);
    // Written by itself, it goes round: held here as written, for what the scroll does.
    await page.addStyleTag({ content: '.signature { animation: none !important }' });
    /** How much of the signature's last stroke is there: 0 with none of it, 1 with all. */
    const written = () =>
      page
        .locator('.signature path')
        .last()
        .evaluate((path) => 1 - Number.parseFloat(getComputedStyle(path).strokeDashoffset) / 1.02);
    const stands = ['.creative-first', '.intro-statement', '.intro-signature'];
    // Once the spread has come in.
    await settleAnimations(page);
    const before = await Promise.all(stands.map(top));
    const width = await page
      .locator('.signature')
      .evaluate((element) => element.getBoundingClientRect().width);
    expect(await written()).toBeCloseTo(1, 2);

    // A little way on the statement is going, where it stands; the lettering is whole.
    const holds = { type: await holdOf(page, 'type'), copy: await holdOf(page, 'copy') };
    await scrollTo(page, Math.round(holds.copy / 2));
    await expect.poll(() => fade('copy')).toBeLessThan(0.7);
    expect(await fade('copy')).toBeGreaterThan(0);
    expect(await fade('type')).toBe(1);
    expect(Math.abs((await top('.intro-statement')) - (before[1] ?? 0))).toBeLessThan(1);

    // Further, the statement has gone, and the lettering is going, and the signature with
    // it, taken back stroke by stroke; neither has moved in the window, and nothing has grown.
    await scrollTo(page, Math.round(holds.type * 0.75));
    await expect.poll(() => fade('type')).toBeLessThan(0.6);
    expect(await fade('type')).toBeGreaterThan(0);
    expect(await fade('copy')).toBe(0);
    for (const [index, selector] of stands.entries()) {
      if (selector === '.intro-statement') continue;
      expect(Math.abs((await top(selector)) - (before[index] ?? 0))).toBeLessThan(1);
    }
    expect(await written()).toBeCloseTo(0, 2);
    expect(
      await page.locator('.signature').evaluate((element) => element.getBoundingClientRect().width),
    ).toBeCloseTo(width, 1);
    // The signature lies in the lettering's holder: it is as far gone as the lettering.
    await expect(page.locator('.intro-pin[data-pin="type"] .intro-signature')).toHaveCount(1);

    // Further: all are gone and scroll on with the page.
    await scrollTo(page, holds.type + 300);
    for (const pin of ['type', 'copy'] as const) await expect.poll(() => fade(pin)).toBe(0);
    expect(await top('.creative-first')).toBeLessThan((before[0] ?? 0) - 200);

    // And back: all as it was.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => fade('type')).toBe(1);
    await expect.poll(written).toBeCloseTo(1, 2);
    expect(await Promise.all(stands.map(top))).toEqual(before);
  });

  test('the menu comes in where it stands as the spread’s words leave', async ({ page }) => {
    await page.goto('/?webgl=off');
    const menu = page.locator('.gallery-nav');
    const link = menu.locator('a', { hasText: 'Contact' });
    const shown = () => menu.evaluate((nav) => Number(getComputedStyle(nav).opacity));
    const top = () => topOf(page, '.gallery-nav');
    expect(await shown()).toBe(0);
    expect(await top()).toBe(0);
    // Unseen it is not in the way of the pointer; the keyboard finds it, and it shows.
    await expect(link).toHaveCSS('pointer-events', 'none');
    await page.keyboard.press('Tab');
    await link.focus();
    await expect.poll(shown).toBe(1);
    await link.blur();
    await expect.poll(shown).toBe(0);

    // Half-way, over the last of the lettering's stretch: it is coming in, and has not
    // moved.
    const gone = await holdOf(page, 'type');
    const unit = await page
      .locator('.intro-canvas')
      .evaluate((spread) => spread.clientWidth / 1024);
    await page.evaluate((y) => window.scrollTo(0, y), gone - 25 * unit);
    await expect.poll(shown).toBeCloseTo(0.5, 1);
    expect(await top()).toBe(0);
    await page.evaluate((y) => window.scrollTo(0, y), gone + unit);
    await expect.poll(shown).toBe(1);
    expect(await top()).toBe(0);
    await expect(link).toHaveCSS('pointer-events', 'auto');
    // And back.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(shown).toBe(0);
  });

  test('on a page that holds still the spread scrolls away as it is', async ({ page }) => {
    await holdStill(page);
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
    await expect(page.locator('.intro-signature svg.signature')).toBeVisible();
    await expect(page.locator('.intro-signature svg.signature')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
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
    // (Its script is loaded once the page has started.)
    await expect(page.locator('.cursor-trail')).toHaveCount(1);
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    await expect(page.locator('html')).toHaveClass(/has-cursor/);
  });

  test('the cursor’s ring grows with its speed and leaves a trail', async ({ page }) => {
    await page.goto('/contact/');
    const line = page.locator('.cursor-ring .cursor-line');
    const radius = () => line.evaluate((circle) => Number(circle.getAttribute('r')));
    // (Its script is loaded once the page has started.)
    await expect(page.locator('.cursor-trail')).toHaveCount(1);
    await page.mouse.move(200, 300);
    await expect(line).toHaveAttribute('r', /^20/);
    // Fast across the window: the ring is larger than at rest, and drawn out along its
    // way. Noted as it happens: it is round again a frame after the pointer stops.
    await page.locator('.cursor-ring').evaluate((ring: HTMLElement) => {
      const seen = { radius: 0, drawn: false };
      Object.assign(window, { ringSeen: seen });
      new MutationObserver(() => {
        const circle = ring.querySelector('.cursor-line');
        seen.radius = Math.max(seen.radius, Number(circle?.getAttribute('r')));
        seen.drawn ||= ring.style.transform.includes('scale(');
      }).observe(ring, { attributes: true, subtree: true, attributeFilter: ['style', 'r'] });
    });
    for (let x = 200; x <= 900; x += 70) await page.mouse.move(x, 300);
    const widest = await page.evaluate(
      () => (window as unknown as { ringSeen: { radius: number; drawn: boolean } }).ringSeen,
    );
    expect(widest.radius).toBeGreaterThan(21);
    expect(widest.radius).toBeLessThanOrEqual(34);
    expect(widest.drawn).toBe(true);
    // The trail is on its canvas: the line, and its grain beside it.
    const painted = () =>
      page.locator('.cursor-trail').evaluate((canvas: HTMLCanvasElement) => {
        const context = canvas.getContext('2d');
        if (!context) return { line: 0, beside: 0 };
        const scale = canvas.width / window.innerWidth;
        const count = (top: number, height: number) => {
          const data = context.getImageData(
            Math.round(300 * scale),
            Math.round(top * scale),
            Math.round(500 * scale),
            Math.round(height * scale),
          ).data;
          let pixels = 0;
          for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 0) > 0) pixels++;
          return pixels;
        };
        return { line: count(299, 2), beside: count(292, 4) + count(304, 4) };
      });
    const trail = await painted();
    expect(trail.line).toBeGreaterThan(500);
    expect(trail.beside).toBeGreaterThan(0);
    // At rest the ring is its own size again and round, and the trail fades away.
    await expect.poll(radius, { timeout: 5000 }).toBeCloseTo(20, 1);
    await expect(page.locator('.cursor-ring')).not.toHaveAttribute('style', /scale\(/);
    await expect.poll(async () => (await painted()).line, { timeout: 6000 }).toBe(0);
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
    await expect(words.locator('.sr-only')).toHaveText(['I LUV', 'U 2!']);
    // They fill the window: two lines, as wide or as tall as it lets them be.
    const fills = await words.evaluate((message) => {
      const lines = [...message.querySelectorAll('.jelly-line')].map((line) =>
        line.getBoundingClientRect(),
      );
      return {
        across: Math.max(...lines.map((line) => line.width)) / innerWidth,
        down:
          (Math.max(...lines.map((line) => line.bottom)) -
            Math.min(...lines.map((line) => line.top))) /
          innerHeight,
        inside: lines.every((line) => line.left >= 0 && line.right <= innerWidth),
      };
    });
    expect(Math.max(fills.across, fills.down)).toBeGreaterThan(0.9);
    expect(fills.inside).toBe(true);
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
    // The cursor wears it for a while, on whatever page…
    const outline = await worn.getAttribute('d');
    await page.goto('/home/?webgl=off');
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    await expect(page.locator('.cursor-kept path')).toHaveAttribute('d', outline ?? '');
    expect(errors).toEqual([]);
  });

  test('after a while the cursor is its dot again', async ({ page }) => {
    // A heart that has a moment left to be worn, as the page before kept it.
    const outline =
      'M50 20L60 10L75 8L88 15L95 30L92 48L80 65L65 80L50 92L35 80L20 65L8 48L5 30L12 15L25 8L40 10Z';
    await page.addInitScript((kept) => {
      if (sessionStorage.getItem('heart') === null) {
        sessionStorage.setItem('heart', `${Date.now() + 1500}|${kept}`);
      }
    }, outline);
    await page.goto('/contact/?webgl=off');
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    const ring = page.locator('.cursor-ring');
    await expect(ring.locator('.cursor-kept path')).toHaveAttribute('d', outline);
    // Its time is up: the heart goes back into the dot, and is forgotten.
    await expect(ring.locator('.cursor-kept')).toHaveCount(0, { timeout: 6000 });
    await expect(ring).not.toHaveClass(/has-heart/);
    expect(await page.evaluate(() => sessionStorage.getItem('heart'))).toBeNull();
    // A heart whose time was up before the page opened is not worn at all.
    await page.evaluate(
      (kept) => sessionStorage.setItem('heart', `${Date.now() - 10}|${kept}`),
      outline,
    );
    await page.reload();
    await page.mouse.move(400, 300);
    await page.mouse.move(430, 320);
    await expect(page.locator('html')).toHaveClass(/has-cursor/);
    await expect(page.locator('.cursor-kept')).toHaveCount(0);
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
    // One button, at the top of the page: the spread has none of its own, and the menu's
    // is a phone's.
    const indicator = page.locator('.sound-indicator');
    await expect(page.locator('[data-sound]:visible')).toHaveCount(1);
    await expect(indicator).toBeVisible();
    // It says a change in words, for a moment: noted as it happens, since the moment may
    // be over before this test looks.
    await indicator.evaluate((button) => {
      new MutationObserver(() => {
        if ('said' in button.dataset) button.dataset.wasSaid = '';
      }).observe(button, { attributes: true, attributeFilter: ['data-said'] });
    });
    await indicator.click();
    await expect(indicator).toHaveAttribute('aria-pressed', 'true');
    await expect(indicator.locator('[data-sound-state]')).toHaveText('On');
    await expect(indicator).toHaveAccessibleName('Sound: On');
    await expect(page.locator('html')).toHaveAttribute('data-audio', /^(on|playing)$/);
    await expect(indicator).toHaveAttribute('data-was-said', '');
    await page.mouse.move(400, 300);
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
    const link = page.locator('.site-nav a', { hasText: 'Contact' });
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
    expect(before).toHaveLength('Contact'.length);
    await expect(link.locator('.jelly-letter')).toHaveCount(0);

    await link.hover();
    await expect(link).toHaveAttribute('data-hot', '');
    const letters = link.locator('.jelly-letter');
    await expect(letters).toHaveCount(before.length);
    await expect(link).toHaveAccessibleName('Contact');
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
    await expect(link).not.toHaveAttribute('data-hot');
    await expect(link.locator('.jelly-letter')).toHaveCount(0);
    await expect(link).toHaveCSS('text-decoration-line', 'underline');
  });

  test('on a page that holds still a link keeps its plain underline', async ({ page }) => {
    await holdStill(page);
    await page.goto('/peguinandwhale/');
    const link = page.locator('.site-nav a', { hasText: 'Contact' });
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
  const read = () =>
    card.evaluate((element) => {
      const frame = element.querySelector('.clip')?.getBoundingClientRect();
      const media = element.querySelector('.clip > .artwork')?.getBoundingClientRect();
      // `--inner-shift` is "0 <percent of the frame height>%".
      const percent = element.style.getPropertyValue('--inner-shift').split(' ')[1] ?? '';
      if (!frame || !media) return { inner: Number.NaN, bare: Number.NaN, offset: Number.NaN };
      return {
        inner: Number.parseFloat(percent) / 100,
        // Positive if the media leaves bare any of its frame that is in the window: it
        // drifts further than it overhangs the frame, but only out of sight.
        bare: Math.max(
          media.top - Math.max(frame.top, 0),
          Math.min(frame.bottom, innerHeight) - media.bottom,
        ),
        offset: ((media.top + media.bottom) / 2 - (frame.top + frame.bottom) / 2) / frame.height,
      };
    });
  await expect.poll(async () => (await read()).inner).not.toBeNaN();
  const before = await read();
  expect(before.bare).toBeLessThanOrEqual(0);

  // The card moves up the screen; its media lags behind, so it moves down in the frame.
  await page.evaluate(() => scrollBy(0, 240));
  await expect.poll(async () => (await read()).inner).toBeGreaterThan(before.inner);
  const after = await read();
  expect(after.bare).toBeLessThanOrEqual(0);
  expect(after.offset).toBeCloseTo(after.inner, 3);
});

test('the first card comes in with the first of the scroll, and the spread is as it was', async ({
  page,
  isMobile,
}) => {
  const sizes = isMobile
    ? [
        [390, 844],
        [320, 568],
      ]
    : [
        [1440, 900],
        [1440, 780],
        [1920, 960],
        [2560, 1100],
        [1024, 768],
      ];
  // As it moves, then holding still (which the tab keeps, so that comes last).
  for (const motion of ['on', 'off'] as const) {
    for (const [width = 0, height = 0] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto(`/?webgl=off&motion=${motion}`);
      const seen = await page.evaluate(() => {
        const box = (selector: string) =>
          document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();
        const words = document.createRange();
        const statement = document.querySelector('.intro-statement');
        if (statement) words.selectNodeContents(statement);
        const rules = [...document.querySelectorAll('.home-composition .ruled-line')]
          .map((rule) => rule.getBoundingClientRect())
          .filter((rule) => rule.height > 0);
        return {
          card: box('.project-card').top,
          words: words.getBoundingClientRect().bottom,
          spread: box('.intro-hero').bottom,
          rules: Math.min(...rules.map((rule) => rule.top)),
        };
      });
      const where = `${width} by ${height}, motion ${motion}`;
      // Not to be seen before any scroll, nor ever over the words…
      expect(seen.card, where).toBeGreaterThan(Math.max(height, seen.words));
      // …but no further off than it has to be.
      // (A phone's spread has a length of its own, whatever the statement says.)
      const still = motion === 'off' ? seen.words + width * 0.25 : seen.words;
      const near = isMobile ? seen.spread - width * 0.25 : still;
      expect(seen.card, where).toBeLessThan(Math.max(height, near) + width * 0.08);
      // The spread's rules and the gallery's are not mixed.
      expect(seen.rules, where).toBeGreaterThan(seen.spread - 1);
    }
  }
});

test.describe('the strengths of the effects', () => {
  /**
   * What the root says of them (src/lib/effects.ts), as the editor's sliders set it.
   * Every test says them all first: the site's own may be anything (src/data/effects.json).
   */
  const tune = (page: Page, strengths: Record<string, number>) =>
    page.evaluate((text) => {
      document.documentElement.dataset.tune = text;
      // What is drawn only as the page scrolls is drawn again.
      window.dispatchEvent(new Event('resize'));
    }, JSON.stringify(strengths));

  test('change a card’s drift on a page that is open', async ({ page }) => {
    await page.goto('/home/');
    const card = page.locator('.project-card:not(.desktop-only)').first();
    const scale = () => card.evaluate((element) => element.style.getPropertyValue('--inner-scale'));
    await tune(page, {});
    await expect.poll(scale).toBe('1.300');
    await tune(page, { drift: 1.5 });
    await expect.poll(scale).toBe('1.450');
    // At none the picture is its frame's size, and stays put.
    await tune(page, { drift: 0 });
    await expect.poll(scale).toBe('1.000');
    await page.evaluate(() => scrollBy(0, 200));
    await expect
      .poll(() => card.evaluate((element) => element.style.getPropertyValue('--inner-shift')))
      .toBe('0 0.000%');
  });

  test('set how fast the awards go by', async ({ page }) => {
    await page.goto('/cleopatrajeans/');
    // Every line of them: the desktop's, and the ones a phone canvas has in its place.
    const tracks = page.locator('.marquee-track');
    const seconds = () =>
      tracks.evaluateAll((elements) =>
        elements.map((element) => Number.parseFloat(getComputedStyle(element).animationDuration)),
      );
    const faster = (times: number) =>
      page.evaluate(
        (value) => document.documentElement.style.setProperty('--tune-marquee', value),
        String(times),
      );
    await faster(1);
    const designed = await seconds();
    expect(designed.length).toBeGreaterThan(0);
    for (const duration of designed) expect(duration).toBeGreaterThan(0);
    await faster(2);
    const tuned = await seconds();
    expect(tuned).toHaveLength(designed.length);
    tuned.forEach((duration, line) => {
      expect(duration).toBeCloseTo((designed[line] ?? Number.NaN) / 2, 3);
    });
  });

  test('set how far a card leans under the pointer', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the lean needs a mouse');
    await page.goto('/home/?wash=none');
    const card = page.locator('.featured-work .project-card').first();
    await card.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    /** The furthest the card leans as the pointer goes to its right edge. */
    const lean = async () => {
      await page.mouse.move(5, 5);
      await expect(card).not.toHaveAttribute('data-tilt');
      const box = await card.locator('.card-surface').boundingBox();
      if (!box) throw new Error('The card is not on the page');
      const y = Math.max(box.y, 60) + 100;
      await page.mouse.move(box.x + box.width / 2, y);
      await page.mouse.move(box.x + box.width - 4, y, { steps: 12 });
      await page.waitForTimeout(700);
      return card.evaluate((element) =>
        Math.abs(Number.parseFloat(element.style.getPropertyValue('--tilt-ry')) || 0),
      );
    };
    await tune(page, {});
    const designed = await lean();
    expect(designed).toBeGreaterThan(3);
    await tune(page, { tilt: 2 });
    expect(await lean()).toBeCloseTo(designed * 2, 0);
    await tune(page, { tilt: 0 });
    expect(await lean()).toBe(0);
  });
});

test.describe('phone', () => {
  test.skip(({ isMobile }) => !isMobile, 'touch layout');

  test('a page has one heading, and a phone sets it as the owner drew it', async ({ page }) => {
    const slug = slugsInOrder.find((name) => projectFile(name).awards);
    test.skip(!slug, 'no project has awards');
    await page.goto(`/${slug}/`);
    const heading = page.locator('.case-header h1');
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(heading).toHaveCSS('text-transform', 'uppercase');
    // The category, the title, the client, the credits and one line of awards, in that order.
    await expect(page.locator('.marquee')).toHaveCount(1);
    const parts = ['.project-category', 'h1', '.project-client', '.project-credits', '.marquee'];
    const tops = await Promise.all(
      parts.map((part) =>
        page.locator(`.case-header ${part}`).evaluate((e) => {
          const { top, bottom } = e.getBoundingClientRect();
          return { top, bottom };
        }),
      ),
    );
    for (const [index, { top }] of tops.entries()) {
      expect(top, parts[index]).toBeGreaterThanOrEqual((tops[index - 1]?.bottom ?? 0) - 1);
    }
  });

  test('a phone heading has the first window to itself, whatever the window', async ({ page }) => {
    test.slow(); // every case study
    // The longest titles are made smaller to fit in the last window.
    const sizes = [
      { width: 390, height: 844 },
      { width: 390, height: 664 },
      { width: 360, height: 480 },
    ];
    for (const slug of slugsInOrder) {
      await page.goto(`/${slug}/?webgl=off`);
      for (const size of sizes) {
        await page.setViewportSize(size);
        const seen = await page.evaluate(() => {
          const range = document.createRange();
          const reach = (selector: string) => {
            // Of its texts alone: the title also holds the layer of its scene.
            const texts = [...document.querySelectorAll(selector)]
              .flatMap((element) => [...element.childNodes])
              .filter((node) => node.nodeType === Node.TEXT_NODE);
            const boxes = texts.flatMap((text) => {
              range.selectNodeContents(text);
              return [...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0);
            });
            return {
              top: Math.min(...boxes.map((box) => box.top)),
              bottom: Math.max(...boxes.map((box) => box.bottom)),
              left: Math.min(...boxes.map((box) => box.left)),
              right: Math.max(...boxes.map((box) => box.right)),
            };
          };
          const heading = document.querySelector('.case-header h1');
          const below = [...document.querySelectorAll('.phone-canvas .panel, .phone-rule')]
            .map((element) => element.getBoundingClientRect())
            .filter((box) => box.width > 0)
            .map((box) => box.top);
          return {
            block: document.querySelector('.case-header')?.getBoundingClientRect().height,
            title: reach('.case-header h1'),
            meta: reach('.project-meta p'),
            awards: document.querySelector('.case-header .marquee')?.getBoundingClientRect().bottom,
            lines: heading
              ? Math.round(
                  heading.getBoundingClientRect().height /
                    Number.parseFloat(getComputedStyle(heading).lineHeight),
                )
              : 0,
            first: Math.min(...below),
            wide: document.documentElement.scrollWidth,
          };
        });
        const where = `${slug}, ${size.width} by ${size.height}`;
        expect(seen.block, where).toBeCloseTo(size.height, 0);
        // It has as many lines as the page has counted on (src/lib/phone-heading.ts)…
        expect(seen.lines, where).toBe(titleLines(projectFile(slug).title));
        // …and all of it is in the window…
        for (const part of [seen.title, seen.meta]) {
          expect(part.top, where).toBeGreaterThan(20);
          expect(part.bottom, where).toBeLessThan(size.height);
          expect(part.left, where).toBeGreaterThanOrEqual(0);
          expect(part.right, where).toBeLessThanOrEqual(size.width);
        }
        expect(seen.awards ?? 0, where).toBeLessThan(size.height);
        // …and what follows starts no higher than where the window ends.
        expect(seen.first - size.height, where).toBeGreaterThan(-1.5);
        expect(seen.wide, where).toBe(size.width);
      }
    }
  });

  test('the menu fills the window, leads on, and is put away by Escape', async ({ page }) => {
    await page.goto('/peguinandwhale/?wash=none');
    const button = page.getByRole('button', { name: 'Menu' });
    const links = page.locator('.nav-links');
    await expect(links).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.tap();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(links).toBeVisible();
    const contact = links.locator('a', { hasText: 'Contact' });
    await expect(contact).toHaveCSS('opacity', '1');
    const window = page.viewportSize();
    const box = await links.boundingBox();
    expect([box?.x, box?.y, box?.width]).toEqual([0, 0, window?.width]);
    // The page under it does not scroll; the cross stays where the lines were.
    await expect(page.locator('html')).toHaveCSS('overflow', 'hidden');
    await page.keyboard.press('Escape');
    await expect(links).toBeHidden();
    await expect(page.locator('html')).not.toHaveCSS('overflow', 'hidden');

    // The sound is in the menu here, and says what a press does.
    await expect(page.locator('.sound-indicator')).toBeHidden();
    await button.tap();
    const sound = links.locator('[data-sound]');
    await expect(sound).toHaveText(/Sound\s+on/i);
    await sound.tap();
    await expect(sound).toHaveText(/Sound\s+off/i);
    await expect(page.locator('html')).toHaveAttribute('data-audio', /^(on|playing)$/);

    await contact.tap();
    await page.waitForURL('**/contact/');
    await expect(page.locator('.nav-links')).toBeHidden();
  });

  test('the card in the middle of the window has its title up', async ({ page }) => {
    await page.goto('/home/?webgl=off');
    const cards = page.locator('.project-card[data-overlay]:visible');
    const title = page.locator('.hover-title');
    for (const index of [2, 3]) {
      const card = cards.nth(index);
      await card.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await expect(title).toHaveClass(/visible/);
      await expect(title).toHaveText((await card.getAttribute('data-overlay')) ?? '');
    }
    // Between two cards there is none.
    await cards.nth(2).evaluate((element) => {
      window.scrollBy(0, element.getBoundingClientRect().bottom - window.innerHeight / 2);
    });
    await expect(title).not.toHaveClass(/visible/);
  });

  test('a case study stands on its phone canvas, panel for panel', async ({ page }) => {
    await page.goto('/visitcalifornia/');
    await expect(page.locator('.case-header h1')).toBeVisible();
    await expect(page.locator('.phone-rule').first()).toBeVisible();
    // The first copy: 20 units of the canvas's 320 in from the left, 280 wide.
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    const copy = await page.locator('.panel-copy').first().boundingBox();
    expect(copy?.x).toBeCloseTo((20 / 320) * width, 0);
    expect(copy?.width).toBeCloseTo((280 / 320) * width, 0);
    // A picture may be far wider than the window; the page is not.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });

  test('a panel that waits beside the window comes in with the scroll', async ({ page }) => {
    await page.goto('/visitcalifornia/');
    const clip = page.locator('.panel[data-phone-motion]').first();
    const moved = () =>
      clip.evaluate((element) => parseFloat(element.style.getPropertyValue('--move-x')) || 0);
    expect(await moved()).toBe(0);
    await clip.evaluate((element) => {
      window.scrollTo(0, element.getBoundingClientRect().top + window.scrollY);
    });
    // 170 units of the canvas to the left: half the window.
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    await expect.poll(moved).toBeCloseTo((-170 / 320) * width, 0);
    const box = await clip.locator('.panel-content').boundingBox();
    expect(box?.x).toBeCloseTo(0, 0);
  });

  test.describe('on a page that holds still', () => {
    test.use({ calm: true });

    test('such a panel stands where its travel ends', async ({ page }) => {
      await page.goto('/visitcalifornia/');
      const clip = page.locator('.panel[data-phone-motion]').first();
      const width = await page.evaluate(() => document.documentElement.clientWidth);
      await expect
        .poll(() =>
          clip.evaluate((element) => parseFloat(element.style.getPropertyValue('--move-x'))),
        )
        .toBeCloseTo((-170 / 320) * width, 0);
      // And a picture that goes from side to side by itself stays where it is.
      const pan = page.locator('.panel[data-phone-pan] > .panel-content').first();
      expect(await pan.evaluate((element) => getComputedStyle(element).animationName)).toBe('none');
    });
  });
});

test.describe('a page that holds still', () => {
  test.use({ calm: true });

  test('nothing moves: no cursor, no autoplay, no parallax, no tilt', async ({ page }) => {
    await page.goto('/home/');
    await expect(page.locator('html')).toHaveAttribute('data-calm', '');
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

// The owner's decision (December 2026): the site does not ask whether the system wants
// less motion. A phone that has that set shows the site as every other does.
test.describe('where the system asks for less motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the site moves as it does everywhere', async ({ page }) => {
    await page.goto('/home/');
    await expect(page.locator('html')).not.toHaveAttribute('data-calm');
    // Its scenes are not turned away…
    await expect(page.locator('[data-webgl-scene="media-cards"]')).toHaveAttribute(
      'data-webgl-state',
      /waiting|loading|running/,
    );
    // …its cursor is there to draw, and a card's picture drifts in its frame.
    await expect(page.locator('.cursor-trail')).toHaveCount(1);
    const card = page.locator('.composition [data-inner-parallax]').first();
    await expect
      .poll(() => card.evaluate((element) => element.style.getPropertyValue('--inner-shift')))
      .not.toBe('');
  });

  test('a page holds still where the address asks, for the rest of the visit', async ({ page }) => {
    await page.goto('/home/?motion=off');
    await expect(page.locator('html')).toHaveAttribute('data-calm', '');
    await page.goto('/contact/');
    await expect(page.locator('html')).toHaveAttribute('data-calm', '');
    await expect(page.locator('[data-webgl-scene="text"]')).toHaveAttribute(
      'data-webgl-reason',
      'motion off',
    );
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
