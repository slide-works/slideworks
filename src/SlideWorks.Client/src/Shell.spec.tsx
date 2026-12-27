import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';
import { AppRoutes } from './AppRoutes';
import { me, profile } from './test-support/fixtures/screens';
import { fontsLoaded } from './test-support/phone';
import { inside, openRoute } from './test-support/phoneRoutes';
import { stubApi } from './test-support/stubApi';

const route = { hooksConfig: { route: '/profile' } };

test('with no zone saved the shell sends the browser zone once, as fromBrowser', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: { ...me, timeZone: null } },
    '/api/me/profile': { json: profile },
  });
  const bodies: unknown[] = [];
  await page.route('**/api/me/time-zone', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: profile });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('profile-identity-panel')).toBeVisible();

  await expect.poll(() => bodies.length).toBe(1);
  const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  expect(bodies).toEqual([{ timeZone: browserZone, fromBrowser: true }]);
});

test('with a zone saved the shell sends nothing', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
  const bodies: unknown[] = [];
  await page.route('**/api/me/time-zone', (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: profile });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('profile-identity-panel')).toBeVisible();

  expect(bodies).toEqual([]);
});

for (const width of [768, 844]) {
  test(`Shell_WhenTextIsDoubledOnAWideScreen_ShouldKeepTheBarOnScreen ${width}`, async ({
    mount,
    page,
  }) => {
    await openRoute(mount, page, '/decks', width);
    const nav = page.getByRole('banner').getByRole('navigation');
    await expect(nav).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);

    await inside(page.getByTestId('user-menu-button'), width);
    expect(await page.getByRole('banner').evaluate((bar) => bar.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const brand = (await page.getByRole('banner').getByRole('link').first().boundingBox())!;
    for (const link of await nav.getByRole('link').all()) {
      const box = (await link.boundingBox())!;
      const apart =
        box.y >= brand.y + brand.height ||
        box.x >= brand.x + brand.width ||
        box.y + box.height <= brand.y;
      expect(apart, 'a link lies over the brand').toBe(true);
    }
  });
}

for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'on touch' : 'with a mouse', () => {
    test.use({ hasTouch });

    test('Shell_WhenTextIsNormalOnAWideScreen_ShouldKeepTheBarOnOneLine', async ({
      mount,
      page,
    }) => {
      await openRoute(mount, page, '/decks', 768);
      await fontsLoaded(page);
      const middles = [];
      for (const part of [
        page.getByRole('banner').getByRole('link', { name: 'SlideWorks' }),
        page.getByRole('banner').getByRole('navigation'),
        page.getByTestId('admin-link'),
        page.getByTestId('user-menu-button'),
      ]) {
        const box = (await part.boundingBox())!;
        middles.push(box.y + box.height / 2);
      }
      expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(2);
      // The words too, not only the boxes around them.
      const wordsTop = (link: Locator) =>
        link.evaluate((el) => {
          const words = document.createRange();
          // Admin's word stands in a part of its own, beside its count.
          words.selectNodeContents(el.querySelector('[aria-hidden]') ?? el);
          return words.getBoundingClientRect().top;
        });
      const section = page.getByRole('banner').getByRole('link', { name: 'Decks', exact: true });
      const apart = (await wordsTop(page.getByTestId('admin-link'))) - (await wordsTop(section));
      expect(Math.abs(apart)).toBeLessThan(2);
    });
  });
}
