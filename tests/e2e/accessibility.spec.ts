import AxeBuilder from '@axe-core/playwright';
import { sideWorks } from '../routes';
import { expect, settleAnimations, test } from './fixtures';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const routes = [
  '/',
  '/home/',
  '/peguinandwhale/',
  '/moonments/',
  '/showroomonice/',
  ...(sideWorks.length > 0 ? ['/side-works/'] : []),
  '/contact/',
];

for (const route of routes) {
  test(`${route} has no WCAG A/AA violations apart from the brand palette`, async ({ page }) => {
    await page.goto(route);
    await settleAnimations(page);
    const results = await new AxeBuilder({ page })
      .withTags(WCAG)
      // Acid green on paper is the portfolio's signature and fails contrast by design.
      // Visitors who ask for more contrast get the palette tested below instead.
      .disableRules(['color-contrast'])
      .analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });

  test(`${route} meets WCAG AA contrast with prefers-contrast: more`, async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto(route);
    await settleAnimations(page);
    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(
      results.violations.flatMap((violation) =>
        violation.nodes.map((node) => node.target.join(' ')),
      ),
    ).toEqual([]);
  });
}
