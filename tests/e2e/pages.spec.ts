import { pageRoutes, projectSlugs } from '../routes';
import { expect, test } from './fixtures';

for (const route of pageRoutes) {
  test(`${route} renders without errors`, async ({ page, errors }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Nando Correa/);
    await expect(page.locator('main#main')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

// Readymag addressed each spread by its position: /1 intro, /2 gallery, then the case
// studies in reading order, then Contact and the Playground, which this site no longer has.
const readymagRoutes = {
  '/1/': '/intro/',
  '/2/': '/home/',
  '/3/': '/peguinandwhale/',
  [`/${projectSlugs.length + 2}/`]: '/wonderful-mixes/',
  [`/${projectSlugs.length + 3}/`]: '/contact/',
  [`/${projectSlugs.length + 4}/`]: '/home/',
};
for (const [from, to] of Object.entries(readymagRoutes)) {
  test(`Readymag URL ${from} redirects to ${to}`, async ({ page }) => {
    await page.goto(from);
    await expect(page).toHaveURL((url) => url.pathname === to);
  });
}

test('case studies link to their neighbours in reading order', async ({ page }) => {
  await page.goto('/peguinandwhale/');
  await expect(page.locator('.neighbors a[rel="prev"]')).toHaveAttribute('href', '/home/');
  await expect(page.locator('.neighbors a[rel="next"]')).toHaveAttribute(
    'href',
    '/visitcalifornia/',
  );
  await page.goto('/wonderful-mixes/');
  await expect(page.locator('.neighbors a[rel="next"]')).toHaveAttribute('href', '/contact/');
  // The contact page has no footer: its end leads round to the opening page.
  await page.goto('/contact/');
  await expect(page.locator('.page-footer')).toHaveCount(0);
  await expect(page.locator('a[data-wash-onward]')).toHaveAttribute('href', '/');
});
