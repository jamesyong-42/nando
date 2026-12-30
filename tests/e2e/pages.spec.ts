import { oldAddresses } from '../../src/lib/old-addresses';
import { backgrounds, pageRoutes, projectFile, projectSlugs, slugsInOrder } from '../routes';
import { expect, test } from './fixtures';

const [first = '', second = ''] = slugsInOrder;
const last = slugsInOrder.at(-1) ?? '';

for (const route of pageRoutes) {
  test(`${route} renders without errors`, async ({ page, errors }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Nando Correa/);
    await expect(page.locator('main#main')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test.describe('the background', () => {
  // It is there from the first paint: no script has a part in it.
  test.use({ javaScriptEnabled: false });

  for (const route of ['/', '/home/', `/${first}/`, '/contact/']) {
    test(`of ${route} is the one the site is set to`, async ({ page }) => {
      const { desktop, phone } = backgrounds();
      const paper = (page.viewportSize()?.width ?? 0) <= 700 ? phone : desktop;
      const channels = [1, 3, 5].map((at) => Number.parseInt(paper.slice(at, at + 2), 16));
      await page.goto(route);
      await expect(page.locator('html')).toHaveCSS(
        'background-color',
        `rgb(${channels.join(', ')})`,
      );
      // What a phone's browser colours its own bars with.
      const bars = page.locator('meta[name="theme-color"]');
      await expect(bars.first()).toHaveAttribute('content', phone);
      await expect(bars.last()).toHaveAttribute('content', desktop);
    });
  }
});

// Readymag addressed each spread by its position: /1 intro, /2 gallery, then the case
// studies in reading order, then Contact and the Playground, which this site no longer has.
const readymagRoutes = {
  '/1/': '/intro/',
  '/2/': '/home/',
  '/3/': `/${first}/`,
  [`/${slugsInOrder.length + 2}/`]: `/${last}/`,
  [`/${slugsInOrder.length + 3}/`]: '/contact/',
  [`/${slugsInOrder.length + 4}/`]: '/home/',
};
for (const [from, to] of Object.entries(readymagRoutes)) {
  test(`Readymag URL ${from} redirects to ${to}`, async ({ page }) => {
    await page.goto(from);
    await expect(page).toHaveURL((url) => url.pathname === to);
  });
}

// The WordPress site before this one had its projects under /home/project/: each address
// leads to the case study of the same work, or to the gallery where there is none.
const oldRoutes = Object.entries(oldAddresses(projectSlugs));
for (const [from, to] of [oldRoutes[0], oldRoutes.find(([, to]) => to === '/home/')]
  .filter((route) => route !== undefined)
  .filter((route, index, all) => all.indexOf(route) === index)) {
  test(`the old address ${from} leads to ${to}`, async ({ page }) => {
    await page.goto(`${from}/`);
    await expect(page).toHaveURL((url) => url.pathname === to);
  });
}

test('every case study has the index of all projects above its neighbours', async ({ page }) => {
  await page.goto(`/${second}/?wash=none`);
  const index = page.locator('#project-index');
  const summary = index.locator('summary');
  await summary.scrollIntoViewIfNeeded();
  await expect(index.getByRole('link')).toHaveCount(0);
  await summary.click();
  await expect(index.getByRole('link')).toHaveCount(slugsInOrder.length);
  await expect(index.locator('a[aria-current="page"]')).toHaveAttribute('href', `/${second}/`);
  const [foot, neighbours] = await Promise.all(
    [index, page.locator('.neighbors')].map((part) => part.boundingBox()),
  );
  expect((foot?.y ?? 0) + (foot?.height ?? 0)).toBeLessThanOrEqual((neighbours?.y ?? 0) + 1);
});

test('no card of the gallery comes to lie over another, however far the page is', async ({
  page,
}) => {
  for (const route of ['/', '/home/']) {
    await page.goto(`${route}?webgl=off`);
    const lying = await page.evaluate(async () => {
      const cards = [...document.querySelectorAll('.featured-work .card-surface')];
      const over: string[] = [];
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      const end = document.documentElement.scrollHeight - innerHeight;
      for (let y = 0; y < end; y += innerHeight / 4) {
        scrollTo({ top: y, behavior: 'instant' });
        await frame();
        await frame();
        const boxes = cards
          .map((card, index) => ({ index, box: card.getBoundingClientRect() }))
          .filter(({ box }) => box.width > 0 && box.bottom > -200 && box.top < innerHeight + 200);
        for (const [at, a] of boxes.entries()) {
          for (const b of boxes.slice(at + 1)) {
            const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (across > 0 && down > 0) over.push(`${a.index} and ${b.index} at ${Math.round(y)}`);
          }
        }
      }
      return over;
    });
    expect(lying, route).toEqual([]);
  }
});

test('case studies link to their neighbours in reading order', async ({ page }) => {
  await page.goto(`/${first}/`);
  await expect(page.locator('.neighbors a[rel="prev"]')).toHaveAttribute('href', '/home/');
  await expect(page.locator('.neighbors a[rel="next"]')).toHaveAttribute('href', `/${second}/`);
  await page.goto(`/${last}/`);
  await expect(page.locator('.neighbors a[rel="next"]')).toHaveAttribute('href', '/contact/');
  // The contact page has no footer: its end leads round to the opening page.
  await page.goto('/contact/');
  await expect(page.locator('.page-footer')).toHaveCount(0);
  await expect(page.locator('a[data-wash-onward]')).toHaveAttribute('href', '/');
});

test('the gallery shows no outline when a link leads to it', async ({ page }) => {
  // It takes the focus, for the keyboard to go on from there; outlined, its lower edge
  // showed as two dashes beside the footer.
  await page.goto('/home/#work');
  const gallery = page.locator('#work');
  await expect(gallery).toBeFocused();
  await expect(gallery).toHaveCSS('outline-style', 'none');
});

test('pictures have rounded corners, except those as wide as the page', async ({ page }) => {
  await page.goto('/pocketmustang/');
  const radius = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
  // A canvas unit: the desktop's canvas is 1024 of them wide, a phone's 320.
  const unit = await page
    .locator('.case-composition')
    .evaluate(
      (element) => element.getBoundingClientRect().width / (innerWidth <= 700 ? 320 : 1024),
    );
  // What the project file asks for; a picture it says nothing about has two units.
  const { panels } = projectFile('pocketmustang');
  const film = panels.find((panel) => panel.type === 'film')?.radius ?? 0;
  expect(film).toBeGreaterThan(0);
  expect(await radius('.panel-film.rounded .film')).toBeCloseTo(film * unit, 1);
  const print = panels.find((panel) => panel.src?.includes('overhead-mustang-poster'));
  expect(print).toBeDefined();
  const poster = '.panel-image.rounded:has(img[src*="overhead-mustang-poster"]) .card-frame';
  expect(await radius(poster)).toBeCloseTo((print?.radius ?? 2) * unit, 1);
  // One as wide as the page has the window's corners, unless its panel says how far.
  const wide = panels.find((panel) => panel.src?.includes('ford-phone-poster'));
  const whole = page.locator('.panel-image:has(img[src*="ford-phone-poster"])');
  await expect(whole).toHaveCount(1);
  if (wide?.radius === undefined) await expect(whole).not.toHaveClass(/rounded/);
});

test('a picture as wide as the page is rounded where its panel says how far', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'On a phone nothing as wide as the screen is rounded.');
  // The first there is: the editor can take the radius off every one of them.
  const found = slugsInOrder
    .flatMap((slug) => projectFile(slug).panels.map((panel, index) => ({ slug, panel, index })))
    .find(({ panel }) => {
      const [left = 0, , width = 0] = panel.frame;
      return panel.type !== 'copy' && (panel.radius ?? 0) > 0 && left <= 4 && left + width >= 1020;
    });
  test.skip(!found, 'No case study has one.');
  if (!found) return;
  await page.goto(`/${found.slug}/`);
  const unit = await page
    .locator('.case-composition')
    .evaluate((element) => element.getBoundingClientRect().width / 1024);
  const holder = page.locator('.case-panels > .panel').nth(found.index);
  await expect(holder).toHaveClass(/rounded/);
  const radius = await holder
    .locator('.panel-content > *')
    .first()
    .evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius));
  expect(radius).toBeCloseTo((found.panel.radius ?? 0) * unit, 1);
});
