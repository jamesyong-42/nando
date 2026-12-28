/**
 * What a phone is given of the site's effects: the scenes, the finger's trail with the
 * secret it draws, the sway with how the phone is held, and videos on a phone that starts
 * none by itself.
 */
import type { CDPSession, Page } from '@playwright/test';
import { expect, serveStandInImages, serveStandInVideos, test } from './fixtures';

test.skip(({ isMobile }) => !isMobile, 'touch screens only');

/** A finger put down, led along a way and lifted. */
async function draw(page: Page, way: readonly (readonly [x: number, y: number])[], pause = 8) {
  const session: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: readonly [number, number]) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
    });
  const [first, ...rest] = way;
  if (!first) throw new Error('No way to go');
  await send('touchStart', first);
  for (const at of rest) {
    await send('touchMove', at);
    await page.waitForTimeout(pause);
  }
  await send('touchEnd');
}

/** The schoolbook heart about a point, clockwise from its cleft. */
const heart = (x: number, y: number, size: number) =>
  Array.from({ length: 71 }, (_, step): [number, number] => {
    const at = (step / 70) * 2 * Math.PI;
    const down = 13 * Math.cos(at) - 5 * Math.cos(2 * at) - 2 * Math.cos(3 * at) - Math.cos(4 * at);
    return [x + Math.sin(at) ** 3 * size, y - (down / 16) * size];
  });

test('the scenes run, on WebGL 2, and leave the page as it is at rest', async ({
  page,
  errors,
}) => {
  await serveStandInImages(page);
  await page.goto('/home/');
  for (const name of ['media-cards', 'text']) {
    const host = page.locator(`[data-webgl-scene="${name}"]`);
    await expect(host).toHaveAttribute('data-webgl-state', 'running', { timeout: 20_000 });
    await expect(host).toHaveAttribute('data-webgl-backend', 'webgl2');
  }
  await expect(page.locator('.project-card .webgl-surface.showing')).toHaveCount(0);
  // The page is no wider than the phone for the canvases over its lettering.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  expect(errors).toEqual([]);
});

test('a finger leaves a trail, and has no ring', async ({ page }) => {
  await page.goto('/contact/?webgl=off');
  await expect(page.locator('.cursor-trail')).toHaveCount(1);
  const painted = () =>
    page.locator('.cursor-trail').evaluate((canvas: HTMLCanvasElement) => {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
      return data ? data.some((value) => value > 0) : false;
    });
  expect(await painted()).toBe(false);
  await draw(
    page,
    Array.from({ length: 12 }, (_, step): [number, number] => [80 + step * 18, 600 - step * 4]),
  );
  expect(await painted()).toBe(true);
  await expect(page.locator('.cursor-ring')).toBeHidden();
  await expect(page.locator('html')).not.toHaveClass(/has-cursor/);
  await expect.poll(painted).toBe(false);
});

test('a heart drawn with a finger is answered, and worn above the next one', async ({ page }) => {
  await page.goto('/contact/?webgl=off');
  await expect(page.locator('.cursor-trail')).toHaveCount(1);
  // What watches the pen is loaded with the first stroke: it is told of it afterwards.
  await draw(page, heart(200, 520, 110));
  await expect(page.locator('.heart-message')).toBeVisible();
  await expect(page.locator('.cursor-ring.has-heart')).toHaveCount(1, { timeout: 10_000 });
  await expect(page.locator('.heart-message')).toBeHidden({ timeout: 10_000 });
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 200, y: 600 }],
  });
  const kept = page.locator('.cursor-kept');
  await expect(kept).toBeVisible();
  const foot = await kept.evaluate((element) => element.getBoundingClientRect().bottom);
  expect(foot).toBeLessThan(590);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(kept).toBeHidden();
});

/** The phone held at two angles, in degrees: across the screen, and down it. */
const hold = (page: Page, across: number, down: number) =>
  page.evaluate(
    ([gamma, beta]) =>
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { gamma, beta })),
    [across, down] as const,
  );
const swayOf = (page: Page) =>
  page
    .locator('.project-card > .card-surface')
    .first()
    .evaluate((element) => Number.parseFloat(element.style.translate) || 0);

test('the pictures sway with how the phone is held', async ({ page }) => {
  await serveStandInImages(page);
  await page.goto('/home/');
  await expect(page.locator('.cursor-trail')).toHaveCount(1);
  // However it is held is level: only a change of that moves anything.
  await expect
    .poll(async () => {
      await hold(page, 4, 40);
      return page.locator('.project-card[data-tilt]').count();
    })
    .toBeGreaterThan(0);
  expect(Math.abs(await swayOf(page))).toBeLessThan(0.5);
  await hold(page, 14, 40);
  await expect.poll(() => swayOf(page)).toBeGreaterThan(1.5);
  // By a few pixels, however far it is turned.
  await hold(page, 34, 40);
  await page.waitForTimeout(500);
  expect(await swayOf(page)).toBeLessThan(15);
});

test('an iPhone is asked for its readings on a press that leads nowhere', async ({ page }) => {
  await page.addInitScript(() => {
    let asked = 0;
    // As Safari does: refused unless a press asks. (Not by `navigator.userActivation`:
    // whatever a test evaluates in the page counts there.)
    let pressed = false;
    addEventListener(
      'click',
      () => {
        pressed = true;
        setTimeout(() => (pressed = false));
      },
      true,
    );
    Object.assign(DeviceOrientationEvent, {
      requestPermission: () => {
        asked++;
        document.documentElement.dataset.asked = String(asked);
        return pressed
          ? Promise.resolve('granted')
          : Promise.reject(new DOMException('', 'NotAllowedError'));
      },
    });
  });
  await serveStandInImages(page);
  await page.goto('/home/');
  await expect(page.locator('html')).toHaveAttribute('data-asked', '1');
  await hold(page, 4, 40);
  await expect(page.locator('.project-card[data-tilt]')).toHaveCount(0);
  // The menu's button is about the menu.
  await page.getByRole('button', { name: 'Menu' }).tap();
  await expect(page.locator('html')).toHaveAttribute('data-asked', '1');
  await page.getByRole('button', { name: 'Menu' }).tap();
  // (Its links fill the window until it has gone.)
  await expect(page.locator('#menu')).toBeHidden();
  await page.touchscreen.tap(8, 300);
  await expect(page.locator('html')).toHaveAttribute('data-asked', '2');
  await expect
    .poll(async () => {
      await hold(page, 4, 40);
      return page.locator('.project-card[data-tilt]').count();
    })
    .toBeGreaterThan(0);
});

test.describe('with reduced motion', () => {
  test('there is no trail and no sway, and the page is its HTML', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/home/');
    await expect(page.locator('[data-webgl-scene="media-cards"]')).toHaveAttribute(
      'data-webgl-reason',
      'prefers-reduced-motion',
    );
    await page.waitForTimeout(500);
    await hold(page, 4, 40);
    await hold(page, 24, 40);
    await expect(page.locator('.cursor-trail')).toHaveCount(0);
    await expect(page.locator('[data-tilt]')).toHaveCount(0);
  });
});

test('videos a phone would not start by itself start with the first touch', async ({ page }) => {
  // A phone that saves power: no video plays before the page is touched, and a refusal is
  // said as Safari says it.
  await page.addInitScript(() => {
    // (Not `navigator.userActivation`: whatever a test evaluates in the page counts there.)
    let touched = false;
    addEventListener('touchend', () => (touched = true), true);
    const play = Reflect.get(HTMLMediaElement.prototype, 'play') as unknown;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      return touched
        ? Reflect.apply(play as () => Promise<void>, this, [])
        : Promise.reject(new DOMException('', 'NotAllowedError'));
    };
  });
  await serveStandInImages(page);
  await serveStandInVideos(page);
  await page.goto('/home/');
  const video = page.locator('.project-card video').first();
  await video.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  const paused = () => video.evaluate((element: HTMLVideoElement) => element.paused);
  await page.waitForTimeout(800);
  expect(await paused()).toBe(true);
  // (Beside the cards: on one, the touch would follow its link.)
  await page.touchscreen.tap(6, 400);
  await expect.poll(paused).toBe(false);
  // And the next one starts as it comes into the window.
  const next = page.locator('.project-card video').nth(2);
  await next.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect.poll(() => next.evaluate((element: HTMLVideoElement) => element.paused)).toBe(false);
});
