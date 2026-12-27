import { test, expect } from '@playwright/experimental-ct-react';
import { PHONE } from '../test-support/phone';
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
    await expect(page.getByRole('navigation')).toHaveCount(0);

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
