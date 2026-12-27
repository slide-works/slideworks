import { test, expect } from '@playwright/experimental-ct-react';
import { PHONE, SIDEWAYS, expectTouchSize, fontsLoaded } from '../test-support/phone';
import { inside, openRoute } from '../test-support/phoneRoutes';

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the phone menu holds the sections and the account, and closes on navigation', async ({
    mount,
    page,
  }) => {
    await openRoute(mount, page, '/decks', 360);
    const button = page.getByRole('button', { name: 'Menu, 12 pending requests' });
    const panel = page.getByTestId('user-menu-panel');
    await expect(page.getByTestId('shell-section')).toHaveText('Decks');
    await expect(page.getByRole('banner').getByRole('navigation')).toHaveCount(0);

    await button.click();
    await expect(panel.getByRole('link', { name: 'Decks' })).toBeFocused();
    await expect(panel.getByRole('link', { name: 'Decks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await inside(panel, 360);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();

    await button.click();
    await panel.getByRole('link', { name: 'Templates' }).click();
    await expect(page.getByTestId('location')).toHaveText('/templates');
    await expect(panel).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(page.getByTestId('shell-section')).toHaveText('Templates');

    await button.click();
    await expect(panel.getByRole('link', { name: 'Profile' })).toBeVisible();
    await expect(panel.getByRole('link', { name: /^Admin/ })).toHaveAttribute(
      'href',
      '/admin/users',
    );
    await expect(panel.getByTestId('user-menu-signout')).toBeVisible();
  });

  test('turning the phone with the menu open closes it and keeps focus', async ({
    mount,
    page,
  }) => {
    await openRoute(mount, page, '/decks', 360);
    await page.getByTestId('user-menu-button').click();
    await expect(page.getByTestId('user-menu-panel')).toBeVisible();

    await page.setViewportSize({ width: 900, height: 400 });

    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
    await expect(page.getByTestId('user-menu-button')).toBeFocused();
  });
});

test('the wide top bar shows the logo, and the user menu says who is signed in', async ({
  mount,
  page,
}) => {
  await openRoute(mount, page, '/decks', 1280, false);
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'SlideWorks' }).locator('img'),
  ).toBeVisible();

  await page.getByTestId('user-menu-button').click();

  await expect(page.getByTestId('user-menu-header-avatar')).toBeVisible();
  await expect(page.getByTestId('user-menu-profile')).toBeFocused();
  await expect(page.getByTestId('user-menu-profile')).toHaveCSS('text-align', 'left');
});

test.describe('with large text', () => {
  test.use(PHONE);

  for (const [width, size] of [
    [320, '200%'],
    [360, '200%'],
    [320, '150%'],
    [360, '150%'],
  ] as const) {
    test(`PhoneMenu_At200PercentText_ShouldBeWhollyOnScreen (${width} px, ${size})`, async ({
      mount,
      page,
    }) => {
      await openRoute(mount, page, '/decks', width);
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), size);
      await fontsLoaded(page);

      await page.getByTestId('user-menu-button').click();

      const panel = page.getByTestId('user-menu-panel');
      const rem = (16 * parseInt(size)) / 100;
      const box = (await panel.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(rem - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(width - rem + 0.5);
      // The words wrap: nothing in the menu is cut off or scrolls sideways.
      const cut = await panel.evaluate((el) =>
        [el, ...el.querySelectorAll('*')].map((part) => part.scrollWidth - part.clientWidth),
      );
      expect(Math.max(...cut)).toBeLessThanOrEqual(1);
    });
  }
});

test.describe('on a sideways phone', () => {
  test.use(SIDEWAYS);

  test('PhoneMenu_OnASidewaysPhone_ShouldShowThereIsMore', async ({ mount, page }) => {
    await openRoute(mount, page, '/decks', 740);
    await page.setViewportSize(SIDEWAYS.viewport);

    await page.getByTestId('user-menu-button').click();

    const panel = page.getByTestId('user-menu-panel');
    const fade = panel.locator('[data-fade]');
    await expect(fade).toBeVisible();
    const foot = (await panel.boundingBox())!;
    const faded = (await fade.boundingBox())!;
    expect(Math.abs(faded.y + faded.height - (foot.y + foot.height))).toBeLessThanOrEqual(2);
    const rows = await panel
      .locator('a, button')
      .evaluateAll((all) => all.map((row) => row.getBoundingClientRect().toJSON() as DOMRect));
    for (const row of rows) expect(row.height).toBeGreaterThanOrEqual(43.9);
    // The account's name and four rows fit before anything is scrolled.
    expect(rows.filter((row) => row.bottom <= foot.y + foot.height).length).toBeGreaterThanOrEqual(
      4,
    );

    await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect(fade).toHaveCount(0);
  });
});

for (const { pointer, hasTouch } of [
  { pointer: 'touch', hasTouch: true },
  { pointer: 'mouse', hasTouch: false },
]) {
  test.describe(`the wide menu with ${pointer}`, () => {
    test.use({ hasTouch, viewport: { width: 844, height: 390 } });

    test('UserMenu_OnAWideScreen_ShouldSizeItsButtonAndRowsForThePointer', async ({
      mount,
      page,
    }) => {
      await openRoute(mount, page, '/decks', 844, false);
      await page.setViewportSize({ width: 844, height: 390 });
      const button = page.getByTestId('user-menu-button');
      if (hasTouch) await expectTouchSize(button);
      else expect((await button.boundingBox())!.height).toBeLessThan(40);
      await button.click();
      await fontsLoaded(page);

      for (const id of ['user-menu-profile', 'user-menu-people', 'user-menu-signout']) {
        const row = page.getByTestId(id);
        if (hasTouch) await expectTouchSize(row);
        else expect((await row.boundingBox())!.height).toBeLessThan(40);
      }
    });
  });
}
