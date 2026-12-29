import type { Locator } from '@playwright/test';
import { expect, serveStandInVideos, test } from './fixtures';

/** What a holder's video is doing. */
const playing = (holder: Locator) =>
  holder.locator('video').evaluate((video: HTMLVideoElement) => ({
    paused: video.paused,
    muted: video.muted,
    time: video.currentTime,
  }));

/** Presses the picture, away from its controls. */
async function pressPicture(holder: Locator) {
  const box = await holder.boundingBox();
  if (!box) throw new Error('The video is not on the page');
  await holder.click({ position: { x: box.width / 2, y: box.height * 0.35 } });
}

test.describe('a video with sound', () => {
  test.beforeEach(async ({ page }) => {
    await serveStandInVideos(page);
    await page.goto('/monolithproject/?wash=none');
  });

  /** The first one on the page that this screen shows. */
  const first = async (page: import('@playwright/test').Page) => {
    const holder = page.locator('.panel:not(.desktop-only, .phone-only) [data-player]').first();
    await holder.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect(holder).toHaveAttribute('data-playing', '');
    return holder;
  };

  test('plays by itself, silently, with the page’s own controls', async ({ page, errors }) => {
    const holder = await first(page);
    expect(await playing(holder)).toMatchObject({ paused: false, muted: true });
    await expect(holder.locator('video')).not.toHaveAttribute('controls');
    const sound = holder.getByRole('button', { name: /Sound: Off/ });
    await expect(sound).toHaveAttribute('aria-pressed', 'false');
    // It says so on the picture: the dots of the sound stay when the rest has gone.
    await expect(sound).toHaveCSS('opacity', '1');
    expect(errors).toEqual([]);
  });

  test('is given its sound by a press on its picture, then pauses and plays', async ({ page }) => {
    const holder = await first(page);
    await pressPicture(holder);
    await expect.poll(async () => (await playing(holder)).muted).toBe(false);
    expect((await playing(holder)).paused).toBe(false);
    await expect(holder.getByRole('button', { name: /Sound: On/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await pressPicture(holder);
    await expect.poll(async () => (await playing(holder)).paused).toBe(true);
    await expect(holder.getByRole('button', { name: /^Play / })).toBeVisible();
    await pressPicture(holder);
    await expect.poll(async () => (await playing(holder)).paused).toBe(false);
    expect((await playing(holder)).muted).toBe(false);
  });

  test('has buttons that do what they say, and keys', async ({ page }) => {
    const holder = await first(page);
    const pause = holder.getByRole('button', { name: /^Pause / });
    await pause.focus();
    await page.keyboard.press('Enter');
    // Paused, and still silent: only the picture and the sound's button turn it on.
    expect(await playing(holder)).toMatchObject({ paused: true, muted: true });
    await page.keyboard.press('m');
    await expect.poll(async () => (await playing(holder)).muted).toBe(false);
    expect((await playing(holder)).paused).toBe(false);
    await page.keyboard.press('k');
    await expect.poll(async () => (await playing(holder)).paused).toBe(true);
    await page.keyboard.press('Home');
    await expect.poll(async () => (await playing(holder)).time).toBe(0);
    await page.keyboard.press('End');
    await expect.poll(async () => (await playing(holder)).time).toBeGreaterThan(1.5);
    const line = holder.getByRole('slider');
    await expect(line).toHaveAttribute('aria-valuetext', /seconds? of 2 seconds/);
  });

  test('has only one of them heard at a time, and none once it has left the window', async ({
    page,
  }) => {
    const holder = await first(page);
    const next = page.locator('.panel:not(.desktop-only, .phone-only) [data-player]').nth(1);
    await pressPicture(holder);
    await expect.poll(async () => (await playing(holder)).muted).toBe(false);
    await next.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await next.getByRole('button', { name: /Sound: Off/ }).click();
    await expect.poll(async () => (await playing(next)).muted).toBe(false);
    await expect.poll(async () => (await playing(holder)).muted).toBe(true);
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(async () => (await playing(next)).muted).toBe(true);
    expect((await playing(next)).paused).toBe(true);
  });
});

test.describe('on a page that holds still', () => {
  test.use({ calm: true });

  test('a video with sound waits, and starts with its sound when pressed', async ({ page }) => {
    await serveStandInVideos(page);
    await page.goto('/monolithproject/?wash=none');
    const holder = page.locator('.panel:not(.desktop-only, .phone-only) [data-player]').first();
    await holder.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await expect(holder).toHaveAttribute('data-held', '');
    expect(await playing(holder)).toMatchObject({ paused: true });
    await expect(holder.locator('.player-start')).toBeVisible();
    await pressPicture(holder);
    await expect.poll(async () => (await playing(holder)).paused).toBe(false);
    expect((await playing(holder)).muted).toBe(false);
    await expect(holder.locator('.player-start')).toBeHidden();
  });
});

test('a silent loop plays by itself where the system asks for less motion', async ({ page }) => {
  // The site does not ask about it (`calm()` in src/scripts/lib/preferences.ts).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await serveStandInVideos(page);
  await page.goto('/pocketmustang/?wash=none');
  const holder = page
    .locator('.panel:not(.desktop-only, .phone-only) .clip:has(.clip-toggle)')
    .first();
  await holder.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(holder).toHaveAttribute('data-playing', '');
  await expect(holder).not.toHaveAttribute('data-held');
});

test('a silent loop is paused and played by a press on its picture', async ({ page }) => {
  await serveStandInVideos(page);
  // (A page whose loops lie within a phone's window: some run off its side, button and all.)
  await page.goto('/pocketmustang/?wash=none');
  const holder = page
    .locator('.panel:not(.desktop-only, .phone-only) .clip:has(.clip-toggle)')
    .first();
  await holder.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expect(holder).toHaveAttribute('data-playing', '');
  const toggle = holder.locator('.clip-toggle');
  await expect(toggle).toHaveAccessibleName(/^Pause /);
  await pressPicture(holder);
  await expect.poll(async () => (await playing(holder)).paused).toBe(true);
  // Paused, its button stays on the picture, and says what a press will do.
  await expect(toggle).toHaveAccessibleName(/^Play /);
  await expect(toggle).toHaveCSS('opacity', '1');
  expect((await playing(holder)).muted).toBe(true);
  await toggle.click();
  await expect.poll(async () => (await playing(holder)).paused).toBe(false);
});
