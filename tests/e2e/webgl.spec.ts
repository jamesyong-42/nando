import type { Page } from '@playwright/test';
import { isHandInPlace } from '../../src/lib/wash-lead';
import { projectFile, projectSlugs } from '../routes';
import { expect, serveStandInImages, settleAnimations, test } from './fixtures';

const strings = '[data-webgl-scene="intro-strings"]';
const cards = '[data-webgl-scene="media-cards"]';
const titles = '[data-webgl-scene="titles"]';
const text = '[data-webgl-scene="text"]';
const wash = '[data-webgl-scene="wash"]';
// The wrapper has no height of its own, so check an actual rule line.
const rule = '.intro-rules i >> nth=0';

type Locator = ReturnType<Page['locator']>;
/** Whether the HTML's own letters are painted, or left to a canvas. */
const painted = (block: Locator) =>
  block.evaluate((element) => getComputedStyle(element).webkitTextFillColor !== 'rgba(0, 0, 0, 0)');
/** Selects everything in `block`, as dragging across it does. */
const select = (block: Locator) =>
  block.evaluate((element) => document.getSelection()?.selectAllChildren(element));
/** The shadow the page paints for selected text of `block`: `none` where a canvas draws it. */
const selectionShadow = (block: Locator) =>
  block.evaluate((element) => getComputedStyle(element, '::selection').textShadow);

/**
 * Waits until the opening spread has opened: its lettering and statement have arrived
 * and are the page's HTML again, and the strings struck with them have rung out.
 */
async function spreadAtRest(page: Page) {
  for (const scene of [`.intro-type > ${titles}`, strings, text]) {
    await expect(page.locator(scene)).toHaveAttribute('data-webgl-state', 'running', {
      timeout: 15_000,
    });
  }
  for (const lettering of ['.intro-type', '.intro-statement']) {
    await expect.poll(() => painted(page.locator(lettering)), { timeout: 15_000 }).toBe(true);
  }
  await expect(page.locator(strings)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
}

test.describe('with a mouse', () => {
  test.skip(({ isMobile }) => isMobile, 'the intro strings need a mouse or trackpad');

  test('the intro rules become strings that can be plucked', async ({ page, errors }) => {
    await page.goto('/');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(host).toHaveAttribute('data-webgl-backend', /^(webgpu|webgl2)$/);
    await expect(host.locator('canvas')).toHaveCount(1);
    // They are struck as the page opens. Once they have rung out the HTML rules show:
    // the strings take over only while they move. (Not merely "not active": on a busy
    // machine that is also true before they are struck.)
    await spreadAtRest(page);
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
    // Once the strings struck at the opening have rung out.
    await spreadAtRest(page);
    const webgl = await page.screenshot({ clip });
    expect(webgl.equals(html), 'the band differs from the page without WebGL').toBe(true);
  });

  test('the strings are struck as the page opens, and lag behind a scroll', async ({
    page,
    errors,
  }) => {
    await page.goto('/');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(host).toHaveAttribute('data-webgl-active', '');
    await expect(host).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
    // The pointer is nowhere near them: it is the page's own movement they answer. A
    // short scroll moves them only for a moment, so it is noted as it happens.
    await host.evaluate((element) => {
      new MutationObserver(() => {
        if (element.hasAttribute('data-webgl-active')) element.dataset.moved = '';
      }).observe(element, { attributes: true, attributeFilter: ['data-webgl-active'] });
    });
    // Down a little and back up, until a change of speed has been seen to push them: on
    // a busy machine a scroll can pass between two frames and leave no speed to measure.
    await expect(async () => {
      for (const way of [1, -1]) {
        for (let step = 0; step < 6; step++) {
          await page.mouse.wheel(0, way * 40);
          await page.waitForTimeout(16);
        }
      }
      await expect(host).toHaveAttribute('data-moved', '', { timeout: 1_500 });
    }).toPass({ timeout: 20_000 });
    await expect(host).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
    expect(errors).toEqual([]);
  });

  test('a page that opens part-way down leaves its strings alone', async ({ page }) => {
    await page.goto('/#work');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await page.waitForTimeout(400);
    await expect(host).not.toHaveAttribute('data-webgl-active');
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

test.describe('the opening spread’s lettering', () => {
  const type = (page: Page) => page.locator('.intro-type');
  const host = (page: Page) => page.locator(`.intro-type > ${titles}`);
  const statement = (page: Page) => page.locator('.intro-statement');

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'the lettering needs a mouse or trackpad');

    test('arrives as the page opens, then is the page’s HTML again', async ({ page, errors }) => {
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          // The page shows the lettering itself if its scenes take over three seconds to
          // start. A machine busy with other tests may take longer; here the page waits.
          const patience = document.createElement('style');
          patience.textContent = '[data-webgl-arrives] { animation-delay: 60s !important; }';
          document.head.append(patience);
          // The arrival lasts a second or two, so it is noted as it happens: what the
          // page paints of the lettering while its canvas draws it, and that the
          // statement was the text scene's meanwhile.
          const noted = document.documentElement.dataset;
          new MutationObserver(() => {
            const lettering = document.querySelector('.intro-type');
            if (lettering?.querySelector(':scope > .webgl-scene[data-webgl-active]')) {
              noted.letteringFill ??= getComputedStyle(lettering).webkitTextFillColor;
            }
            if (document.querySelector('.intro-statement[data-webgl-text]')) noted.statement = '';
          }).observe(document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ['data-webgl-active', 'data-webgl-text'],
          });
        });
      });
      await page.goto('/');
      // Withheld from the first paint, for the scenes to bring in.
      expect(await painted(type(page))).toBe(false);
      expect(await painted(statement(page))).toBe(false);
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      // The canvas draws the large letters as they fatten from hairlines, and the
      // statement comes after them, line by line. Then both are the page's again.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text', { timeout: 15_000 });
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-lettering-fill', 'rgba(0, 0, 0, 0)');
      await expect(root).toHaveAttribute('data-statement', '');
      expect(await painted(type(page))).toBe(true);
      expect(await painted(statement(page))).toBe(true);
      await expect(host(page).locator('canvas')).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('at rest the spread is exactly its HTML', async ({ page }) => {
      // Two rows of the lettering and the statement. Below the signature: where that
      // lies over the letters, Chromium blends their edges a shade differently on a page
      // where both have run an entrance animation, as the page without WebGL has.
      const clip = { x: 0, y: 270, width: 1100, height: 380 };
      await page.goto('/?webgl=off');
      await settleAnimations(page);
      const html = await page.screenshot({ clip });

      await page.goto('/');
      await spreadAtRest(page);
      await settleAnimations(page);
      const webgl = await page.screenshot({ clip });
      expect(webgl.equals(html), 'the spread differs from the page without WebGL').toBe(true);
    });

    test('wears thin as the page scrolls on, and comes back', async ({ page, errors }) => {
      await page.goto('/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
      // The statement goes first, worn thin in the same way.
      const wornAt = (pin: string, share: number) =>
        page.evaluate(
          ([name, part]) => {
            const holder = document.querySelector<HTMLElement>(`[data-pin="${name}"]`);
            const hold = Number.parseFloat(holder?.style.getPropertyValue('--hold') ?? '');
            window.scrollTo(0, Math.round(hold * part));
          },
          [pin, share] as const,
        );
      await wornAt('copy', 0.5);
      await expect(statement(page)).toHaveAttribute('data-webgl-text', '');
      expect(await painted(type(page))).toBe(true);
      // Part-way through the lettering's own stretch.
      await wornAt('type', 0.7);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      expect(await painted(type(page))).toBe(false);
      // It stays the canvas's for as long as the page is left there.
      await page.waitForTimeout(600);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(await painted(type(page))).toBe(true);
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text');
      expect(errors).toEqual([]);
    });

    test('opens into outlines under the pointer', async ({ page, errors }) => {
      // Tall enough to take the pointer out of the lettering's reach.
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.goto('/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
      const box = await page.locator('.creative-second').boundingBox();
      if (!box) throw new Error('The lettering is not on screen');
      await page.mouse.move(box.x + box.width / 3, box.y + box.height / 4, { steps: 6 });
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      expect(await painted(type(page))).toBe(false);
      await page.mouse.move(box.x + box.width / 3, 980, { steps: 6 });
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
      expect(await painted(type(page))).toBe(true);
      expect(errors).toEqual([]);
    });

    test('is the page’s own, in its own way, if the scenes cannot start', async ({ page }) => {
      await page.route(/three\.webgpu/, (route) => route.abort());
      await page.goto('/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'failed', { timeout: 15_000 });
      expect(await painted(type(page))).toBe(true);
      await expect(page.locator(text)).toHaveAttribute('data-webgl-state', 'failed');
      expect(await painted(statement(page))).toBe(true);
    });
  });

  test('is simply there where the scenes do not run', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    expect(await painted(type(page))).toBe(true);
    expect(await painted(statement(page))).toBe(true);
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'off');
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

/**
 * Moves the pointer to and fro over a card until its canvas answers. More than once if
 * need be: a machine that draws in software can get through a whole sweep between two
 * frames, which leaves the scene no movement to measure.
 */
async function stir(page: Page, from: { x: number; y: number }, canvas: Locator) {
  const there = [...Array(21).keys()];
  const path = [...there, ...there.toReversed()];
  const until = Date.now() + 40_000;
  // Looked at after every step: where a frame takes a second, so does a step.
  for (let taken = 0; Date.now() < until; taken++) {
    const step = path[taken % path.length] ?? 0;
    await page.mouse.move(from.x + step * 14, from.y + step * 4);
    await page.waitForTimeout(20);
    if (await canvas.evaluate((element) => element.classList.contains('showing'))) return;
  }
  throw new Error('The card did not answer the pointer');
}

test.describe('the featured cards', () => {
  const host = (page: Page) => page.locator(cards);
  const showing = (page: Page) => page.locator('.project-card .webgl-surface.showing');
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
        await open(page, `?hover=${effect}`);
        const card = firstCard(page);
        const box = await card.boundingBox();
        if (!box) throw new Error('The first card is not on screen');
        await stir(page, { x: box.x + 80, y: box.y + 120 }, card.locator('.webgl-surface'));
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
      // (The card leans for as long as the pointer is on it: one sweep is enough.)
      await expect(firstCard(page).locator('.webgl-surface')).toHaveClass(/showing/);
      expect(errors).toEqual([]);
    });
  });
});

test.describe("a case study's pictures and loops", () => {
  const host = (page: Page) => page.locator(cards);
  /** The frame of each card: what leans, and what holds the canvas. */
  const frames = '.panel[data-card] :is(.card-frame, .clip)';
  const showing = (page: Page) => page.locator(`${frames} > .webgl-surface.showing`);
  /** A picture that stands on the page, and a loop that runs off its sides. */
  const framed = (page: Page) => page.locator('.panel[data-card="framed"]').first();
  const bleed = (page: Page) => page.locator('.panel[data-card="bleed"]:has(.clip)').first();

  test.beforeEach(async ({ page }) => {
    await serveStandInImages(page);
  });

  test("touch screens keep the page's own pictures", async ({ page, isMobile, errors }) => {
    test.skip(!isMobile, 'touch screens only');
    await page.goto('/bmwmseries/');
    await expect(host(page)).toHaveAttribute('data-webgl-reason', 'needs a mouse or trackpad');
    await expect(page.locator(`${frames} > .webgl-surface`)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'the card effects need a mouse or trackpad');

    /** Puts a card in the middle of the window, all at once. */
    const bring = (card: Locator) =>
      card.evaluate((panel) => {
        const box = panel.querySelector('.card-frame, .clip')?.getBoundingClientRect();
        if (!box) throw new Error('The panel is not a card');
        window.scrollBy({ top: box.top - (innerHeight - box.height) / 2, behavior: 'instant' });
      });
    /** Where a card's frame is in the window, in whole pixels inside it. */
    async function boxOf(card: Locator) {
      const box = await card.locator('.card-frame, .clip').boundingBox();
      if (!box) throw new Error('The card is not on screen');
      return {
        x: Math.ceil(box.x) + 1,
        y: Math.ceil(box.y) + 1,
        width: Math.floor(box.width) - 2,
        height: Math.floor(box.height) - 2,
      };
    }
    async function open(page: Page, query = '', path = '/bmwmseries/') {
      // Without the wash: these tests scroll about the page, and must stay on it.
      await page.goto(`${path}?wash=none${query}`);
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    }

    test('at rest they are plain HTML; their canvases draw while the page scrolls', async ({
      page,
      errors,
    }) => {
      await page.goto('/bmwmseries/?wash=none&webgl=off');
      await page.mouse.move(5, 5);
      await bring(framed(page));
      const clip = await boxOf(framed(page));
      const html = await page.screenshot({ clip });

      await open(page);
      await page.mouse.move(5, 5);
      await bring(framed(page));
      // The jump itself was a scroll: its flex comes to rest, and the page shows its own.
      await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(await boxOf(framed(page))).toEqual(clip);
      await expect(async () => {
        expect(await page.screenshot({ clip })).toEqual(html);
      }).toPass({ timeout: 8_000 });

      // Scroll steadily for a second, as a wheel or trackpad would.
      await page.evaluate(() => {
        let last = performance.now();
        const end = last + 1000;
        const tick = (now: number) => {
          scrollBy(0, (now - last) * 0.5);
          last = now;
          if (now < end) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await expect(showing(page).first()).toBeVisible();
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 8_000 });
      await expect(showing(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('a picture that stands on the page leans under the pointer, with light on it', async ({
      page,
      errors,
    }) => {
      await open(page);
      const card = framed(page);
      await bring(card);
      await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
      const frame = card.locator('.card-frame, .clip');
      const transform = () => frame.evaluate((element) => getComputedStyle(element).transform);
      expect(await transform()).toBe('none');

      const box = await boxOf(card);
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 4 });
      await expect(card).toHaveAttribute('data-tilt', '');
      await expect.poll(transform).toMatch(/^matrix3d\(/);
      await expect(frame.locator('> .webgl-surface')).toHaveClass(/showing/);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');

      await page.mouse.move(5, 5);
      await expect(card).not.toHaveAttribute('data-tilt', { timeout: 8_000 });
      expect(await transform()).toBe('none');
      await expect(showing(page)).toHaveCount(0);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(errors).toEqual([]);
    });

    test('one that runs off the page is pulled about, but does not lean', async ({
      page,
      errors,
    }) => {
      // A page with a silent loop from one side of the window to the other.
      await open(page, '', '/microuniverse/');
      const card = bleed(page);
      await bring(card);
      await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
      const box = await boxOf(card);
      await stir(
        page,
        { x: box.x + 200, y: box.y + box.height / 3 },
        card.locator('.clip > .webgl-surface'),
      );
      await expect(card).not.toHaveAttribute('data-tilt');

      await page.mouse.move(5, 5);
      await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
      expect(errors).toEqual([]);
    });

    test('?hover=none leaves them alone under the pointer', async ({ page, errors }) => {
      await open(page, '&hover=none');
      const card = framed(page);
      await bring(card);
      await expect(showing(page)).toHaveCount(0, { timeout: 8_000 });
      const box = await boxOf(card);
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.3, { steps: 6 });
      await page.waitForTimeout(300);
      await expect(card).not.toHaveAttribute('data-tilt');
      await expect(showing(page)).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('they stay as the page sets them', async ({ page, isMobile }) => {
      test.skip(isMobile, 'the card effects need a mouse or trackpad');
      await page.goto('/bmwmseries/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'off');
      const card = framed(page);
      await card.scrollIntoViewIfNeeded();
      await card.hover();
      await page.waitForTimeout(300);
      await expect(card).not.toHaveAttribute('data-tilt');
      await expect(page.locator(`${frames} > .webgl-surface`)).toHaveCount(0);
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
      // Its own letters are not painted, but stay in place to be selected.
      await expect(heading).toBeVisible();
      expect(await painted(heading)).toBe(false);
      await expect(host(page).locator('canvas')).toBeVisible();
      expect(await page.screenshot({ clip })).not.toEqual(html);

      // Away from it the letters close and the HTML heading is back, pixel for pixel.
      await page.mouse.move(4, 700);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 8_000 });
      expect(await painted(heading)).toBe(true);
      expect(await page.screenshot({ clip })).toEqual(html);
      expect(errors).toEqual([]);
    });

    test('a selected heading goes out of focus on the canvas, and comes back as HTML', async ({
      page,
      errors,
    }) => {
      await open(page, '/visitcalifornia/');
      const heading = page.locator('.case-header h1');
      const box = await heading.boundingBox();
      if (!box) throw new Error('The heading is not on screen');
      const clip = { x: box.x, y: box.y, width: box.width, height: Math.round(box.height / 5) };
      const html = await page.screenshot({ clip });

      await select(heading);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      expect(await painted(heading)).toBe(false);
      expect(await selectionShadow(heading)).toBe('none');
      // The ghosts come to rest, and the canvas keeps showing them.
      await page.waitForTimeout(4_500);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      const ghost = await page.screenshot({ clip });
      expect(ghost).not.toEqual(html);
      await page.waitForTimeout(300);
      expect(await page.screenshot({ clip })).toEqual(ghost);

      await page.evaluate(() => document.getSelection()?.removeAllRanges());
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 8_000 });
      expect(await page.screenshot({ clip })).toEqual(html);
      expect(errors).toEqual([]);
    });
  });
});

test.describe('the running text', () => {
  const host = (page: Page) => page.locator(text);
  const statement = (page: Page) => page.locator('.home-statement');
  test.beforeEach(async ({ page }) => {
    await serveStandInImages(page);
  });

  test('touch screens keep the HTML text', async ({ page, isMobile, errors }) => {
    test.skip(!isMobile, 'touch screens only');
    await page.goto('/home/');
    await expect(host(page)).toHaveAttribute('data-webgl-reason', 'needs a mouse or trackpad');
    await expect(page.locator('[data-webgl-text]')).toHaveCount(0);
    await expect(page.locator('.webgl-surface')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'the text effects need a mouse or trackpad');

    async function open(page: Page, path: string) {
      await page.goto(path);
      await page.mouse.move(2, 2);
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).toHaveAttribute('data-webgl-backend', /^(webgpu|webgl2)$/);
    }

    /** Scrolls so that `block` starts a quarter of the way down the window. */
    async function bringIn(block: ReturnType<Page['locator']>) {
      await block.evaluate((element) => {
        const top = element.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.round(top - window.innerHeight / 4), behavior: 'instant' });
      });
    }

    /** The upper part of a block: the pointer and its trail stay below it. */
    async function upperPart(block: ReturnType<Page['locator']>) {
      const box = await block.boundingBox();
      if (!box) throw new Error('The block is not on screen');
      return { x: box.x, y: box.y, width: box.width, height: Math.round(box.height / 3) };
    }

    test('text below the window waits, arrives as it scrolls in and is HTML again', async ({
      page,
      errors,
    }) => {
      await page.goto('/home/?webgl=off');
      await bringIn(statement(page));
      const html = await page.screenshot({ clip: await upperPart(statement(page)) });

      await open(page, '/home/');
      // It waits unpainted, but it is still there to be read, selected and searched.
      await expect(statement(page)).toHaveAttribute('data-webgl-text', '');
      expect(await painted(statement(page))).toBe(false);
      await expect(statement(page)).toBeVisible();
      // By whatever it says now: the statement is content, and the editor rewrites it.
      const words = ((await statement(page).textContent()) ?? '').trim().slice(0, 20);
      expect(words.length).toBeGreaterThan(5);
      await expect(page.getByText(words)).toHaveCount(1);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');

      await bringIn(statement(page));
      // The canvas draws the letters in…
      await expect(statement(page).locator('.webgl-surface')).toHaveClass(/showing/);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      // …and then the page is its HTML again, pixel for pixel.
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text', { timeout: 8_000 });
      await expect(statement(page).locator('.webgl-surface')).not.toHaveClass(/showing/);
      expect(await painted(statement(page))).toBe(true);
      expect(await page.screenshot({ clip: await upperPart(statement(page)) })).toEqual(html);
      expect(errors).toEqual([]);
    });

    test('text that is on screen when the scene starts is left as it is', async ({
      page,
      errors,
    }) => {
      // A window tall enough to show the statement from the start.
      await page.setViewportSize({ width: 1440, height: 2600 });
      await open(page, '/home/');
      await expect(statement(page)).toBeInViewport();
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text');
      await expect(statement(page).locator('.webgl-surface')).not.toHaveClass(/showing/);
      expect(errors).toEqual([]);
    });

    test('the pointer changes the letters around it, and leaves HTML behind', async ({
      page,
      errors,
    }) => {
      await page.goto('/home/?webgl=off');
      await bringIn(statement(page));
      const html = await page.screenshot({ clip: await upperPart(statement(page)) });

      await open(page, '/home/');
      await bringIn(statement(page));
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text', { timeout: 8_000 });
      const clip = await upperPart(statement(page));
      expect(await page.screenshot({ clip })).toEqual(html);

      // Just below the compared part: its letters are within the pointer's reach. It comes
      // from the side and from below: the cursor's trail is a line from where the pointer
      // was to where it is now, and takes two seconds to fade.
      const y = clip.y + clip.height + 24;
      await page.mouse.move(2, y + 120);
      await page.mouse.move(clip.x + 40, y);
      await page.mouse.move(clip.x + 140, y, { steps: 5 });
      await expect(statement(page)).toHaveAttribute('data-webgl-text', '');
      await expect(statement(page).locator('.webgl-surface')).toHaveClass(/showing/);
      await expect
        .poll(async () => (await page.screenshot({ clip })).equals(html), { timeout: 5_000 })
        .toBe(false);

      // And away the way it came.
      await page.mouse.move(2, y + 120);
      await expect(statement(page)).not.toHaveAttribute('data-webgl-text', { timeout: 8_000 });
      expect(await page.screenshot({ clip })).toEqual(html);
      expect(errors).toEqual([]);
    });

    test('case-study copy arrives and is HTML again; emphasis is never redrawn', async ({
      page,
      errors,
    }) => {
      const copy = (target: Page) => target.locator('.project-copy:not(.phone-only)').first();
      await page.goto('/cleopatrajeans/?webgl=off');
      await bringIn(copy(page));
      const html = await page.screenshot({ clip: await upperPart(copy(page)) });

      await open(page, '/cleopatrajeans/');
      await expect(copy(page)).toHaveAttribute('data-webgl-text', '');
      const emphasis = copy(page).locator('em').first();
      await expect(emphasis).toHaveAttribute('data-webgl-kept', '');
      // The words in the serif keep their own paint while the rest is left to the canvas.
      expect(await painted(copy(page))).toBe(false);
      expect(await painted(emphasis)).toBe(true);

      await bringIn(copy(page));
      await expect(copy(page)).not.toHaveAttribute('data-webgl-text', { timeout: 10_000 });
      await expect(emphasis).not.toHaveAttribute('style', /opacity/);
      expect(await page.screenshot({ clip: await upperPart(copy(page)) })).toEqual(html);
      expect(errors).toEqual([]);
    });

    test('copy that rides the scroll arrives in its own time, not at once', async ({
      page,
      errors,
    }) => {
      // The block is moved by the scroll's parallax, which changes its box by rounding
      // errors: that must not count as a new layout, which ends an arrival.
      await open(page, '/pocketmustang/?wash=none');
      const copy = page.locator('.project-copy:not(.phone-only)').first();
      const drawn = copy.locator('.webgl-surface.showing');
      await page.mouse.move(30, 300);
      for (let step = 0; step < 40 && (await drawn.count()) === 0; step++) {
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(80);
      }
      await expect(drawn).toHaveCount(1);
      // A letter takes most of a second: the lines are still coming in half a second on.
      for (let step = 0; step < 5; step++) {
        await page.mouse.wheel(0, 40);
        await page.waitForTimeout(100);
      }
      await expect(drawn).toHaveCount(1);
      await expect(copy).toHaveAttribute('data-webgl-text', '');
      await expect(copy).not.toHaveAttribute('data-webgl-text', { timeout: 10_000 });
      expect(errors).toEqual([]);
    });

    test('selected copy goes out of focus on its canvas, and comes back as HTML', async ({
      page,
      errors,
    }) => {
      const copy = page.locator('.project-copy:not(.phone-only)').first();
      const drawn = copy.locator('.webgl-surface.showing');
      await open(page, '/cleopatrajeans/?wash=none');
      await bringIn(copy);
      await expect(copy).not.toHaveAttribute('data-webgl-text', { timeout: 10_000 });
      await expect(drawn).toHaveCount(0);
      const clip = await upperPart(copy);
      const html = await page.screenshot({ clip });

      await select(copy);
      await expect(copy).toHaveAttribute('data-webgl-text', '');
      await expect(drawn).toHaveCount(1);
      // The canvas draws the ghosts; the page paints none of its own under them, except
      // for the words in the serif, which are the page's throughout.
      expect(await selectionShadow(copy)).toBe('none');
      expect(await selectionShadow(copy.locator('em').first())).toContain('8px');
      // They come to rest, and the canvas keeps showing them.
      await page.waitForTimeout(4_500);
      await expect(drawn).toHaveCount(1);
      const ghost = await page.screenshot({ clip });
      expect(ghost).not.toEqual(html);
      await page.waitForTimeout(300);
      expect(await page.screenshot({ clip })).toEqual(ghost);

      await page.evaluate(() => document.getSelection()?.removeAllRanges());
      await expect(copy).not.toHaveAttribute('data-webgl-text', { timeout: 8_000 });
      await expect(drawn).toHaveCount(0);
      expect(await page.screenshot({ clip })).toEqual(html);
      expect(errors).toEqual([]);
    });

    test('?text=none leaves the text to HTML', async ({ page, errors }) => {
      await open(page, '/home/?text=none');
      await expect(page.locator('[data-webgl-text]')).toHaveCount(0);
      await bringIn(statement(page));
      await page.mouse.move(700, 300);
      await page.mouse.move(760, 320, { steps: 4 });
      await expect(page.locator('[data-webgl-text]')).toHaveCount(0);
      await expect(page.locator('.webgl-surface.showing')).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  });
});

/**
 * The window the wash is driven in with a mouse. Its ink covers all of the window, and a
 * machine without a graphics card (CI) draws that in software: in a large one it gets
 * through a frame in a second or two, and a page change takes minutes.
 */
const WASH_WINDOW = { viewport: { width: 960, height: 600 } };

test.describe('the wash between pages', () => {
  const root = (page: Page) => page.locator('html');
  const host = (page: Page) => page.locator(wash);
  const nextPath = (page: Page) =>
    page
      .locator('.neighbors a[rel="next"]')
      .evaluate((link: HTMLAnchorElement) => new URL(link.href).pathname);
  /** The scroll position at which the runway below the footer begins. */
  const runwayStart = (page: Page) =>
    page.evaluate(
      () =>
        document.documentElement.scrollHeight -
        window.innerHeight -
        (document.querySelector<HTMLElement>('.wash-runway')?.offsetHeight ?? 0),
    );
  /** How far the middle of the heading the wash carries is from the window's, up or down. */
  const titleOffCentre = (page: Page) =>
    page.locator('.wash-title').evaluate((title) => {
      const box = title.getBoundingClientRect();
      return Math.abs(box.top + box.height / 2 - document.documentElement.clientHeight / 2);
    });
  /**
   * Where an element's own lettering is: without the words the wash puts before the
   * heading it carries, and without the canvas a page's heading holds.
   */
  const lettering = (page: Page, selector: string) =>
    page.locator(selector).evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const texts: Node[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.parentElement?.closest('.wash-lead')) texts.push(node);
      }
      const first = texts[0];
      const last = texts.at(-1);
      if (!first || !last) throw new Error('no lettering');
      const range = document.createRange();
      range.setStart(first, 0);
      range.setEnd(last, last.nodeValue?.length ?? 0);
      const { left, top, right, bottom } = range.getBoundingClientRect();
      return { left, top, right, bottom };
    });
  /** Scrolls on by wheel, as a hand would, until another page opens. */
  async function wheelOn(page: Page) {
    const from = page.url();
    for (let i = 0; i < 150 && page.url() === from; i++) {
      // A wheel event that meets a page change may never be answered.
      await Promise.race([page.mouse.wheel(0, 60), page.waitForTimeout(1000)]);
      await page.waitForTimeout(16);
    }
  }

  test.describe('on a touch screen', () => {
    test.skip(({ isMobile }) => !isMobile, 'touch screens only');

    test('it runs, on the WebGL 2 backend, and has its runway', async ({ page, errors }) => {
      await page.goto('/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).toHaveAttribute('data-webgl-backend', 'webgl2');
      await expect(root(page)).toHaveAttribute('data-wash-runway');
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(errors).toEqual([]);
    });

    test('a tapped link opens its page under the wash, which brings the turned heading home', async ({
      page,
      errors,
    }) => {
      // How each page opens: whether covered, and how the heading the wash carries then lies.
      await page.addInitScript(() => {
        const opened: {
          covered: boolean;
          down: number;
          turned: boolean;
          words: number;
          lines: boolean;
        }[] = [];
        Object.assign(window, { opened });
        document.addEventListener('DOMContentLoaded', () => {
          const root = document.documentElement;
          const title = document.querySelector<HTMLElement>('.wash-title');
          if (!title) return;
          const range = document.createRange();
          range.selectNodeContents(title);
          const box = range.getBoundingClientRect();
          opened.push({
            // The words before the heading: a box that the styles paint them in, and the
            // heading's lines once more, for the rule that cuts them out of its letters.
            words: title.querySelector('.wash-lead')?.getBoundingClientRect().width ?? 0,
            lines: title.dataset.lines === title.textContent,
            covered: root.dataset.wash === 'in',
            down: box.height / root.clientHeight,
            turned: getComputedStyle(title).getPropertyValue('--wash-turned').trim() === '1',
          });
        });
      });
      await page.goto('/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      const next = await nextPath(page);
      const link = page.locator('.neighbors a[rel="next"]');
      // The link names the phone heading of its page: where it is set, then as written.
      await expect(link).toHaveAttribute('data-wash-phone', /^-?\d+(,-?\d+){5}\|./);
      await link.evaluate((element) => element.scrollIntoView({ block: 'center' }));
      await link.tap();
      await page.waitForURL((url) => url.pathname === next, { timeout: 15_000 });

      // It opened covered, the heading turned and, as on its page, down most of the window.
      await page.waitForFunction(() => 'opened' in window);
      const opened = await page.evaluate(
        () =>
          (
            window as unknown as {
              opened: {
                covered: boolean;
                down: number;
                turned: boolean;
                words: number;
                lines: boolean;
              }[];
            }
          ).opened[0],
      );
      expect(opened?.words).toBeGreaterThan(20);
      expect(opened?.lines).toBe(true);
      expect(opened?.covered).toBe(true);
      expect(opened?.turned).toBe(true);
      expect(opened?.down).toBeGreaterThan(0.5);
      expect(opened?.down).toBeLessThanOrEqual(1);

      // The wash leaves; the page is its own again, at its top, and scrolls.
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
      await expect(root(page)).not.toHaveAttribute('data-wash');
      const heading = page.locator('.phone-heading');
      await expect(heading).not.toHaveAttribute('data-wash-carried');
      expect(await heading.evaluate((element) => element.style.cssText)).not.toContain('wash');
      // The copy the wash carried lies where the page's own heading does: it was one heading.
      const own = await lettering(page, '.phone-heading h1');
      const copy = await lettering(page, '.wash-title');
      for (const side of ['left', 'top', 'right', 'bottom'] as const) {
        expect(Math.abs(copy[side] - own[side]), side).toBeLessThan(0.75);
      }
      await page.evaluate(() => window.scrollTo(0, 300));
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300);
      expect(errors).toEqual([]);
    });
  });

  test.describe('with a mouse', () => {
    test.skip(({ isMobile }) => isMobile, 'these drive the wash with a wheel and a pointer');
    test.use(WASH_WINDOW);

    test('scrolling on past the footer opens the next page under it', async ({ page, errors }) => {
      // Each frame of every page: where the wash's copy of the heading stands, where the
      // page's own does, whether the wash is still there and whether its canvas draws it.
      await page.addInitScript(() => {
        const seen: {
          top: number;
          middle: number;
          own: number;
          painted: boolean;
          colour: string;
          covered: boolean;
          drawn: boolean;
        }[] = [];
        Object.assign(window, { seen });
        const look = () => {
          const title = document.querySelector('.wash-title');
          const own = document.querySelector('.case-header h1');
          const scene = document.querySelector<HTMLElement>('[data-webgl-scene="wash"]');
          if (title && scene) {
            const box = title.getBoundingClientRect();
            const drawn = 'webglActive' in scene.dataset;
            seen.push({
              top: box.top,
              middle: box.top + box.height / 2 - document.documentElement.clientHeight / 2,
              own: own?.getBoundingClientRect().top ?? 0,
              painted:
                own !== null &&
                getComputedStyle(own).getPropertyValue('-webkit-text-fill-color') !==
                  'rgba(0, 0, 0, 0)',
              colour: own ? getComputedStyle(own).color : '',
              covered: 'wash' in document.documentElement.dataset || drawn,
              drawn,
            });
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await page.goto('/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(root(page)).toHaveAttribute('data-wash-runway');
      // Above the runway the canvas is hidden and the page is its HTML.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      const next = await nextPath(page);
      await page.mouse.move(480, 400);
      await page.evaluate((top) => window.scrollTo(0, top - 100), await runwayStart(page));

      // Part-way in, the wash is up and the page is still this one. The wash brings the
      // next page's heading with it, set as that page sets it.
      await page.mouse.wheel(0, 400);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      expect(new URL(page.url()).pathname).toBe('/peguinandwhale/');
      await expect(page.locator('.wash-title')).toHaveText('Visit California');
      // Before it, the wash's own words: a box they are painted in, and the heading once
      // more for the rule that cuts them out of its first letter.
      await expect(page.locator('.wash-lead')).toHaveCount(1);
      await expect(page.locator('.wash-title')).toHaveAttribute('data-lines', 'Visit California');
      await expect(page.locator('.wash-title')).toHaveCSS('font-weight', '312');
      // It carries the heading half-way down the window.
      expect(await titleOffCentre(page)).toBeLessThanOrEqual(1);

      await wheelOn(page);
      await page.waitForURL((url) => url.pathname === next);
      // The next page opens covered, by its own styles or by its scene, and at its top.
      await expect(async () => {
        const covered =
          (await root(page).getAttribute('data-wash')) === 'in' ||
          (await host(page).getAttribute('data-webgl-active')) !== null;
        expect(covered).toBe(true);
      }).toPass({ timeout: 5000 });
      // Then the wash leaves, and the page is its HTML again.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
      await expect(root(page)).not.toHaveAttribute('data-wash', { timeout: 10_000 });
      await expect(page.locator('.wash-title')).toBeHidden();
      await expect(host(page).locator('canvas')).toBeHidden();

      // Meanwhile the heading waited half-way down the window, and the wash took it up to
      // its place as it left.
      const seen = await page.evaluate(
        () =>
          (
            window as unknown as {
              seen: {
                top: number;
                middle: number;
                own: number;
                painted: boolean;
                colour: string;
                covered: boolean;
                drawn: boolean;
              }[];
            }
          ).seen,
      );
      const under = seen.filter((look) => look.covered);
      expect(under.length).toBeGreaterThan(3);
      // The page opens with the heading where the page before left it…
      expect(Math.abs(under[0]?.middle ?? 99)).toBeLessThanOrEqual(1);
      // …from there it only ever goes up…
      for (const [index, look] of under.entries()) {
        expect(look.top).toBeLessThanOrEqual((under[index - 1]?.top ?? Infinity) + 0.01);
      }
      // …and it is in the heading's place while the wash is still on its way out.
      const home = await page.locator('.case-header h1').evaluate((heading) => {
        return heading.getBoundingClientRect().top;
      });
      expect(under[0]?.top).toBeGreaterThan(home + 50);
      const arrived = under.findIndex((look) => Math.abs(look.top - home) < 0.01);
      expect(arrived).toBeGreaterThan(0);
      expect(arrived).toBeLessThan(under.length - 1);
      // The page's own heading went with it all the way, from the canvas's first frame:
      // where the wash has gone that is the heading that shows, and there is only one.
      const carried = under.filter((look) => look.drawn);
      expect(carried.length).toBeGreaterThan(3);
      expect(carried[0]?.own).toBeGreaterThan(home + 50);
      for (const look of carried) expect(Math.abs(look.own - look.top)).toBeLessThan(0.01);
      // And the page paints it: its own scene leaves it alone while the wash carries it.
      const moved = carried.filter((look) => look.top < (carried[0]?.top ?? 0) - 0.5);
      expect(moved.length).toBeGreaterThan(1);
      expect(carried.every((look) => look.painted)).toBe(true);
      // In its own colour all along, which the wash uncovers as it takes the ink away.
      const acid = await page
        .locator('.case-header h1')
        .evaluate((heading) => getComputedStyle(heading).color);
      expect(carried.every((look) => look.colour === acid)).toBe(true);
      // The wash does not start by standing still: the heading is on its way within a
      // few moments of the canvas taking over, and it is taken along, not sent ahead.
      const waited = carried.findIndex((look) => look.top < (carried[0]?.top ?? 0) - 0.5);
      expect(waited).toBeGreaterThan(0);
      expect(waited).toBeLessThan(carried.length / 2);
      // Then it is the page's again.
      await expect(page.locator('.case-header')).not.toHaveAttribute('data-wash-carried');
      await expect(page.locator('.case-header h1')).toHaveCSS('transform', 'none');

      // One heading throughout: the wash has brought its copy home, and it lies exactly
      // on the page's own.
      const heading = page.locator('.case-header h1');
      await expect(heading).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      expect(await lettering(page, '.wash-title')).toEqual(
        await lettering(page, '.case-header h1'),
      );
      // The words before it were the wash's alone: they have gone with it.
      await expect(page.locator('.wash-lead')).toBeHidden();
      await expect(heading).toHaveText('Visit California');
      expect(errors).toEqual([]);
    });

    /**
     * A page that opens covered, with its clock standing still until it is told to go
     * on: the wash then waits at its first frame, and moves by as much as it is told.
     */
    const opensCoveredAndStill = (page: Page) =>
      page.addInitScript(() => {
        sessionStorage.setItem('wash', `${window.location.pathname}|${Date.now()}`);
        let now = performance.now();
        performance.now = () => now;
        const next = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (draw) => next(() => draw(now));
        // The cover's own last resort (scripts/wash.ts) would go by the real clock.
        const later = window.setTimeout.bind(window);
        const patient = (run: () => void, after?: number) =>
          later(run, after === 4000 ? 600_000 : after);
        Object.assign(window, { setTimeout: patient, goOn: (by: number) => (now += by) });
      });
    /** Lets the standing clock go on, a little at a time, until something holds. */
    const goOnUntil = (page: Page, holds: () => Promise<void>) =>
      expect(async () => {
        await page.evaluate(() => {
          (window as unknown as { goOn: (by: number) => void }).goOn(50);
        });
        await page.waitForTimeout(50);
        await holds();
      }).toPass({ timeout: 60_000, intervals: [50] });
    /** What two pictures of the window have in ink where the words are, and how they differ. */
    const compare = async (page: Page, one: Buffer, other: Buffer) => {
      const lead = await page.locator('.wash-lead').boundingBox();
      if (!lead) throw new Error('the wash has no words before its heading');
      return page.evaluate(
        async ({ sources, box }) => {
          const [a, b] = await Promise.all(
            sources.map(async (source) => {
              const image = new Image();
              image.src = `data:image/png;base64,${source}`;
              await image.decode();
              const canvas = new OffscreenCanvas(image.width, image.height);
              const context = canvas.getContext('2d');
              if (!context) throw new Error('no canvas');
              context.drawImage(image, 0, 0);
              return context.getImageData(0, 0, image.width, image.height);
            }),
          );
          if (!a || !b) throw new Error('two pictures, please');
          const seen = { ink: 0, otherInk: 0, apart: 0 };
          for (let at = 0; at < a.data.length; at += 4) {
            const by = [0, 1, 2].map((part) =>
              Math.abs((a.data[at + part] ?? 0) - (b.data[at + part] ?? 0)),
            );
            if (Math.max(...by) > 204) seen.apart++;
            const x = (at / 4) % a.width;
            const y = Math.floor(at / 4 / a.width);
            const inBox =
              x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
            // Ink is the one thing here that is more blue than green.
            const isInk = ({ data }: ImageData) => (data[at + 2] ?? 0) > (data[at + 1] ?? 0) + 60;
            if (inBox && isInk(a)) seen.ink++;
            if (inBox && isInk(b)) seen.otherInk++;
          }
          return seen;
        },
        { sources: [one.toString('base64'), other.toString('base64')], box: lead },
      );
    };

    test('the page’s own cover and the canvas’s are one picture, with the words before the heading', async ({
      page,
      errors,
    }) => {
      test.slow(); // each of its frames is waited for
      await opensCoveredAndStill(page);
      await page.goto('/visitcalifornia/');
      await expect(host(page)).toHaveAttribute('data-webgl-active', '', { timeout: 45_000 });
      await expect(root(page)).not.toHaveAttribute('data-wash');

      const canvas = await page.screenshot();
      // The page's cover, as its styles paint it before the scene has started.
      const cover = await page.addStyleTag({
        content: `${wash} { visibility: hidden !important }
          .wash { background: var(--splash) !important }
          .wash .wash-title { visibility: visible !important }`,
      });
      const css = await page.screenshot();
      await cover.evaluate((element) => element.parentNode?.removeChild(element));
      const covers = await compare(page, css, canvas);
      expect(covers.ink).toBeGreaterThan(200);
      expect(covers.otherInk).toBeGreaterThan(200);
      // Only the letters' smoothed edges differ: by a shade, where the browser paints text
      // heavier than its outlines and says it is another. A pixel out of place, and more
      // than a thousand would be the other colour altogether.
      expect(covers.apart).toBeLessThan(100);

      // The wash leaves, a little at a time. Once its heading is home, on the page's own,
      // nothing is left of the words. (The navigation lies there too: away with it.)
      await page.addStyleTag({
        content: 'body > :not(main, .wash) { visibility: hidden !important }',
      });
      const top = () => page.locator('.wash-title').evaluate((title) => title.style.cssText);
      await goOnUntil(page, async () => {
        expect(await top()).toContain('--wash-title-drop: 0px');
      });
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      const home = await page.screenshot();
      // (The heading's first letter is there, where they crossed it: in its own colour.)
      expect((await compare(page, home, home)).ink).toBe(0);
      expect(errors).toEqual([]);
    });

    test('on a page that has the words itself, in that place, the wash’s come to lie on them and stay', async ({
      page,
      errors,
    }) => {
      // (The editor moves that picture at any time: then no page has them so.)
      const slug = projectSlugs.find((name) => projectFile(name).panels.some(isHandInPlace));
      test.skip(!slug, 'no page has the words where the wash has them');
      test.slow(); // each of its frames is waited for
      await opensCoveredAndStill(page);
      await page.goto(`/${slug}/`);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '', { timeout: 45_000 });

      // Under the wash the page's own words wait with its heading, where the wash's are.
      const own = page.locator('.panel[data-wash-hand]');
      await expect(own).toHaveAttribute('data-wash-carried', '');
      const [words, picture] = [
        await page.locator('.wash-lead').boundingBox(),
        await own.boundingBox(),
      ];
      if (!words || !picture) throw new Error('the words have no box');
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(words[side] - picture[side]), side).toBeLessThan(1.5);
      }
      const covered = await page.screenshot();
      expect((await compare(page, covered, covered)).ink).toBeGreaterThan(200);

      // The wash leaves. With the heading home, the words are there still: nothing dissolved.
      await page.addStyleTag({
        content: 'body > :not(main, .wash) { visibility: hidden !important }',
      });
      const top = () => page.locator('.wash-title').evaluate((title) => title.style.cssText);
      await goOnUntil(page, async () => {
        expect(await top()).toContain('--wash-title-drop: 0px');
      });
      const home = await page.screenshot();
      expect((await compare(page, home, home)).ink).toBeGreaterThan(200);

      // Then they are the page's again, in their own place.
      await goOnUntil(page, async () => {
        await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 100 });
      });
      await expect(own).not.toHaveAttribute('data-wash-carried');
      await expect(own).toHaveCSS('transform', 'none');
      await expect(own).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('the page that opens stays at its top until the wash has left it', async ({
      page,
      errors,
    }) => {
      // Each frame of every page: how far it is scrolled, while the wash hides any of it.
      // (The wash is gone in little over a second: looks from here would be too few.)
      await page.addInitScript(() => {
        const under: number[] = [];
        Object.assign(window, { under });
        const look = () => {
          const scene = document.querySelector<HTMLElement>('[data-webgl-scene="wash"]');
          const covered =
            'wash' in document.documentElement.dataset ||
            (scene !== null && 'webglActive' in scene.dataset);
          if (covered) under.push(window.scrollY);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await page.goto('/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      const next = await nextPath(page);
      await page.mouse.move(480, 400);
      await page.evaluate((top) => window.scrollTo(0, top - 100), await runwayStart(page));
      await wheelOn(page);
      await page.waitForURL((url) => url.pathname === next);
      await expect(host(page)).toHaveAttribute('data-webgl-active', '', { timeout: 10_000 });

      // Whatever moves the page under the wash, as the scrollbar would, is put back.
      const jumped = await page.evaluate(async () => {
        window.scrollTo({ top: 600, behavior: 'instant' });
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        return window.scrollY;
      });
      expect(jumped).toBe(0);

      // A hand that never stopped scrolling, by wheel and by key: the page stays where
      // its heading lies under the one the wash carries, for as long as any of it shows.
      let left = false;
      for (let i = 0; i < 400 && !left; i++) {
        await page.mouse.wheel(0, 60);
        if (i % 5 === 0) await page.keyboard.press('PageDown');
        left = await page.evaluate(() => {
          const scene = document.querySelector<HTMLElement>('[data-webgl-scene="wash"]');
          return !(
            'wash' in document.documentElement.dataset ||
            (scene !== null && 'webglActive' in scene.dataset)
          );
        });
      }
      expect(left).toBe(true);
      // Every frame the wash was there saw the page at its top.
      const under = await page.evaluate(() => (window as unknown as { under: number[] }).under);
      expect(under.length).toBeGreaterThan(3);
      expect(Math.max(...under)).toBe(0);

      // Once the wash has gone, the page scrolls as any page does.
      await page.mouse.wheel(0, 300);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(errors).toEqual([]);
    });

    test('coming back, the page is above its runway and can be left again', async ({ page }) => {
      test.slow(); // two page changes and a Back
      await page.goto('/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      const next = await nextPath(page);
      await page.mouse.move(480, 400);
      await page.evaluate((top) => window.scrollTo(0, top - 100), await runwayStart(page));
      await wheelOn(page);
      await page.waitForURL((url) => url.pathname === next);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });

      await page.goBack();
      await page.waitForURL((url) => url.pathname === '/peguinandwhale/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      // It stays: the wash has gone and nothing sends the visitor on again.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
      await page.waitForTimeout(1500);
      expect(new URL(page.url()).pathname).toBe('/peguinandwhale/');
      expect(await page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(
        (await runwayStart(page)) + 1,
      );

      await wheelOn(page);
      await page.waitForURL((url) => url.pathname === next);
    });

    test('the looks all cover and carry on to the next page', async ({ page, errors }) => {
      test.slow(); // three looks, a page change each
      // Between them (and the default, above): ink and flat colour, level and spreading, bands;
      // and everything the heading's letters can do.
      for (const [look, letters] of [
        ['blot', 'well'],
        ['tide', 'stir'],
        ['ribbons', 'plain'],
      ]) {
        const query = `?wash=${look}&letters=${letters}`;
        await page.goto(`/peguinandwhale/${query}`);
        await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', {
          timeout: 15_000,
        });
        const next = await nextPath(page);
        await page.mouse.move(480, 400);
        await page.evaluate((top) => window.scrollTo(0, top - 100), await runwayStart(page));
        await wheelOn(page);
        // The next page is asked for with the same looks.
        await page.waitForURL((url) => url.pathname === next && url.search === query);
        await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
        await expect(root(page)).not.toHaveAttribute('data-wash', { timeout: 10_000 });
      }
      expect(errors).toEqual([]);
    });

    test('a project followed from the gallery opens under the wash', async ({ page, errors }) => {
      await serveStandInImages(page);
      await page.goto('/home/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      const row = page.locator('.archive-row').first();
      await row.scrollIntoViewIfNeeded();
      const link = await row.evaluate((a: HTMLAnchorElement) => ({
        path: new URL(a.href).pathname,
        heading: (a.dataset.wash ?? '').replaceAll('\n', ''),
      }));
      expect(link.heading).not.toBe('');
      // What the page is like as it is left, kept for the page that opens: asking the
      // page itself races its going.
      const top = await page.evaluate(() => {
        window.addEventListener('pagehide', () => {
          sessionStorage.setItem(
            'left',
            JSON.stringify({
              top: window.scrollY,
              heading: document.querySelector('.wash-title')?.textContent,
              active: document
                .querySelector('[data-webgl-scene="wash"]')
                ?.hasAttribute('data-webgl-active'),
            }),
          );
        });
        return window.scrollY;
      });
      await row.click();
      await page.waitForURL((url) => url.pathname === link.path);
      // The wash came up by itself, with the heading of the page the link leads to,
      // and the page stayed where it was: that is where Back returns to.
      expect(await page.evaluate(() => sessionStorage.getItem('left'))).toBe(
        JSON.stringify({ top, heading: link.heading, active: true }),
      );
      // The page opens covered, and the wash leaves it as it does after a scroll.
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
      await expect(root(page)).not.toHaveAttribute('data-wash', { timeout: 10_000 });
      await expect(page.locator('.case-header h1')).toBeVisible();
      expect(errors).toEqual([]);
    });

    test('a link followed by keyboard goes under the wash too', async ({ page, errors }) => {
      await serveStandInImages(page);
      await page.goto('/home/');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      const card = page.locator('.project-card').first();
      const path = await card.evaluate((a: HTMLAnchorElement) => new URL(a.href).pathname);
      await card.focus();
      await page.keyboard.press('Enter');
      await expect(host(page)).toHaveAttribute('data-webgl-active', '');
      await page.waitForURL((url) => url.pathname === path);
      await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 10_000 });
      expect(errors).toEqual([]);
    });

    test('?wash=none leaves the page change as it is without WebGL', async ({ page, errors }) => {
      await page.goto('/peguinandwhale/?wash=none');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
      await expect(root(page)).not.toHaveAttribute('data-wash-runway');
      await expect(page.locator('.wash-runway')).toBeHidden();
      await expect(host(page)).not.toHaveAttribute('data-webgl-active');
      expect(errors).toEqual([]);
    });

    test('a covered page whose scene cannot run lets the cover slide away', async ({ page }) => {
      // As the page before would have left it: see the script in Site.astro. And each
      // frame, how far the cover's copy of the heading is from the page's own.
      await page.addInitScript(() => {
        const apart: { state: string; by: number; foot: number }[] = [];
        Object.assign(window, { apart });
        const look = () => {
          const copy = document.querySelector('.wash-title')?.getBoundingClientRect();
          const own = document.querySelector('.case-header h1')?.getBoundingClientRect();
          const state = document.documentElement.dataset.wash ?? '';
          if (copy && own) {
            apart.push({
              state,
              by: Math.max(Math.abs(copy.top - own.top), Math.abs(copy.bottom - own.bottom)),
              foot: own.bottom,
            });
          }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
        if (sessionStorage.getItem('arrived')) return;
        sessionStorage.setItem('arrived', 'yes');
        sessionStorage.setItem('wash', `${window.location.pathname}|${Date.now()}`);
      });
      await page.goto('/visitcalifornia/?webgl=off');
      await expect(host(page)).toHaveAttribute('data-webgl-state', 'off');
      await expect(root(page)).not.toHaveAttribute('data-wash', { timeout: 5000 });
      await expect(page.locator('.case-header h1')).toBeVisible();
      // While the cover slid away, the two headings went up as one, from half-way down the
      // window to the heading's place.
      const apart = await page.evaluate(
        () => (window as unknown as { apart: { state: string; by: number; foot: number }[] }).apart,
      );
      const sliding = apart.filter((look) => look.state === 'out');
      expect(sliding.length).toBeGreaterThan(3);
      for (const look of sliding) expect(look.by).toBeLessThan(0.01);
      const home = await page
        .locator('.case-header h1')
        .evaluate((heading) => heading.getBoundingClientRect().bottom);
      expect(sliding[0]?.foot).toBeGreaterThan(home + 50);
      expect(sliding.at(-1)?.foot).toBeCloseTo(home, 1);
    });
  });
});

test('three.js is only requested where a scene runs', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'script') scripts.push(request.url());
  });
  // Every page has a scene by now; with reduced motion none of them runs.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/contact/');
  await page.waitForLoadState('networkidle');
  expect(scripts.filter((url) => url.includes('three'))).toEqual([]);
});

test.describe('selected text', () => {
  const statement = (page: Page) => page.locator('.home-statement');
  const marking = (block: Locator) =>
    block.evaluate((element) => {
      const style = getComputedStyle(element, '::selection');
      return { colour: style.color, ground: style.backgroundColor, shadow: style.textShadow };
    });

  test('is a soft ghost of the letters in plain HTML', async ({ page }) => {
    await page.goto('/home/?webgl=off');
    await select(statement(page));
    expect(await marking(statement(page))).toEqual({
      colour: 'rgba(0, 0, 0, 0)',
      ground: 'rgba(0, 0, 0, 0)',
      shadow: expect.stringMatching(/0px 0px 8px$/),
    });
  });

  test('is marked the plain way where more contrast is asked for', async ({ page, isMobile }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/home/');
    const { colour, ground, shadow } = await marking(statement(page));
    expect(shadow).toBe('none');
    expect(colour).not.toBe('rgba(0, 0, 0, 0)');
    expect(ground).not.toBe('rgba(0, 0, 0, 0)');
    test.skip(isMobile, 'the scenes need a mouse or trackpad');
    // The scene leaves selected text to the page, under the pointer too.
    await expect(page.locator(text)).toHaveAttribute('data-webgl-state', 'running', {
      timeout: 15_000,
    });
    await statement(page).scrollIntoViewIfNeeded();
    await select(statement(page));
    await statement(page).hover();
    await page.waitForTimeout(600);
    await expect(statement(page)).not.toHaveAttribute('data-webgl-text');
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('scenes stay off and the HTML shows', async ({ page }) => {
    await page.goto('/');
    const host = page.locator(strings);
    await expect(host).toHaveAttribute('data-webgl-state', 'off');
    await expect(host).toHaveAttribute('data-webgl-reason', 'prefers-reduced-motion');
    // Text that would otherwise wait below the window is simply there.
    await page.goto('/home/');
    await expect(page.locator(text)).toHaveAttribute('data-webgl-state', 'off');
    await expect(page.locator('[data-webgl-text]')).toHaveCount(0);
    // And there is no runway below the footer for a wash to come up in.
    await expect(page.locator(wash)).toHaveAttribute('data-webgl-state', 'off');
    await expect(page.locator('.wash-runway')).toBeHidden();
  });
});

test.describe('the wash from the navigation and from the contact page', () => {
  test.skip(({ isMobile }) => isMobile, 'these drive the wash with a wheel and a pointer');
  test.use(WASH_WINDOW);

  const host = (page: Page) => page.locator(wash);
  const link = (page: Page, name: string) => page.locator('.site-nav a', { hasText: name }).last();
  /**
   * How far the window is from where a link to the selected work leads: the gallery's
   * top, but for the margin it asks for (it passes the opening spread's lettering).
   */
  const workFromTop = (page: Page) =>
    page.evaluate(() => {
      const work = document.getElementById('work');
      if (!work) return undefined;
      const margin = Number.parseFloat(getComputedStyle(work).scrollMarginTop);
      return work.getBoundingClientRect().top - margin;
    });
  /** Waits for the wash to have come and gone. */
  async function washed(page: Page) {
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(host(page)).not.toHaveAttribute('data-webgl-active', { timeout: 15_000 });
    await expect(page.locator('html')).not.toHaveAttribute('data-wash', { timeout: 10_000 });
  }

  test('“More Work” leads to where the selected work begins, under the wash', async ({
    page,
    errors,
  }) => {
    await page.goto('/peguinandwhale/');
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(link(page, 'More Work')).toHaveAttribute('href', '/#work');
    await link(page, 'More Work').click();
    // The wash covers this page before the next one opens.
    await expect(host(page)).toHaveAttribute('data-webgl-active', '');
    await page.waitForURL((url) => url.pathname === '/' && url.hash === '#work');
    await washed(page);
    expect(Math.abs((await workFromTop(page)) ?? Infinity)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('on the home page it does the same without leaving the page', async ({ page, errors }) => {
    await page.goto('/');
    await spreadAtRest(page);
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await page.evaluate(() => Object.assign(window, { stayed: true }));
    // From further down the gallery, where its own navigation is in reach.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
    await expect(link(page, 'More Work')).toHaveAttribute('href', '#work');
    await link(page, 'More Work').click();
    await expect(host(page)).toHaveAttribute('data-webgl-active', '');
    await expect.poll(() => new URL(page.url()).hash).toBe('#work');
    await washed(page);
    expect(Math.abs((await workFromTop(page)) ?? Infinity)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => 'stayed' in window)).toBe(true);
    // The page scrolls again once the wash has gone.
    await page.mouse.wheel(0, 300);
    await expect.poll(() => workFromTop(page)).toBeLessThan(-100);
    expect(errors).toEqual([]);
  });

  test('“Contact” is followed under the wash', async ({ page, errors }) => {
    await page.goto('/home/');
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await link(page, 'Contact').click();
    await expect(host(page)).toHaveAttribute('data-webgl-active', '');
    await page.waitForURL((url) => url.pathname === '/contact/');
    await washed(page);
    // On its own page the link is the page that is open: it is left alone.
    await expect(link(page, 'Contact')).not.toHaveAttribute('data-wash');
    expect(errors).toEqual([]);
  });

  test('scrolling on past the end of the contact page opens the opening page', async ({
    page,
    errors,
  }) => {
    await page.goto('/contact/');
    await expect(page.locator('.page-footer')).toHaveCount(0);
    await expect(host(page)).toHaveAttribute('data-webgl-state', 'running', { timeout: 15_000 });
    await expect(page.locator('html')).toHaveAttribute('data-wash-runway');
    await page.mouse.move(700, 450);
    for (let i = 0; i < 150 && new URL(page.url()).pathname === '/contact/'; i++) {
      // A wheel event that meets a page change may never be answered.
      await Promise.race([page.mouse.wheel(0, 60), page.waitForTimeout(1000)]);
      await page.waitForTimeout(16);
    }
    await page.waitForURL((url) => url.pathname === '/');
    // It opens covered and at its top, without the gate of a first arrival.
    await expect(page.locator('html')).not.toHaveAttribute('data-gate');
    await washed(page);
    await expect(page.locator('.intro-hero')).toBeInViewport();
    expect(errors).toEqual([]);
  });
});
