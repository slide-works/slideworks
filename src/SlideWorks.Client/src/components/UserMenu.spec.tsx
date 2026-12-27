import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { LocationProbe } from '../test-support/LocationProbe';
import { flatLibrary, me } from '../test-support/fixtures/screens';
import { PHONE } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { SignOutHarness } from './unsaved/testing/SignOutHarness';

test('user menu signs out and goes to sign-in', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/signin/options': { json: { google: true } },
  });
  const signOuts: string[] = [];
  await page.route('**/api/signout', (route) => {
    signOuts.push(route.request().method());
    return route.fulfill({ status: 204 });
  });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: '/decks' } },
  );
  await expect(page.getByTestId('user-menu-avatar')).toBeVisible();

  await page.getByTestId('user-menu-button').click();
  await expect(page.getByTestId('user-menu-panel')).toContainText(me.email);
  await page.getByTestId('user-menu-signout').click();

  await expect(page.getByTestId('signin-page')).toBeVisible();
  await expect(page.getByTestId('location')).toHaveText('/signin');
  expect(signOuts).toEqual(['POST']);
});

test('proxy sign-in hides Sign out when there is no sign-out URL', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/signin/options': { json: { google: false, proxy: true, signOutUrl: null } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
  await page.getByTestId('user-menu-button').click();
  await expect(page.getByTestId('user-menu-signout')).toHaveCount(0);
});

test('proxy sign-out posts then navigates to the configured URL', async ({ mount, page }) => {
  const signOutUrl = '/proxy-signout';
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/signin/options': { json: { google: false, proxy: true, signOutUrl } },
  });
  const signOuts: string[] = [];
  await page.route('**/api/signout', (route) => {
    signOuts.push(route.request().method());
    return route.fulfill({ status: 204 });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
  await page.getByTestId('user-menu-button').click();
  await page.getByTestId('user-menu-signout').click();
  await expect.poll(() => signOuts).toEqual(['POST']);
  await expect(page).toHaveURL(new RegExp(`${signOutUrl}$`));
});

test('user menu keeps the person signed in when sign-out fails', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/signout': { status: 403, json: { error: 'Cross-site request refused' } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });

  await page.getByTestId('user-menu-button').click();
  await page.getByTestId('user-menu-signout').click();

  await expect(page.getByTestId('user-menu-error')).toHaveText('Couldn’t sign out. Try again.');
  await expect(page.getByTestId('user-menu-signout')).toBeFocused();
  await expect(page.getByTestId('app-shell')).toBeVisible();
});

test('user menu lists People (admin) for an admin and not for anyone else', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true } } });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: '/decks' } },
  );
  await page.getByTestId('user-menu-button').click();
  await expect(page.getByTestId('user-menu-people')).toHaveText('People (admin)');
  await expect(page.getByTestId('user-menu-people')).toHaveAttribute('href', '/admin/users');
});

test('user menu has no People (admin) for a non-admin', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: false } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
  await page.getByTestId('user-menu-button').click();

  await expect(page.getByTestId('user-menu-profile')).toBeVisible();
  await expect(page.getByTestId('user-menu-people')).toHaveCount(0);
});

test.describe('user menu panel', () => {
  test.beforeEach(async ({ mount, page }) => {
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/decks': { json: flatLibrary },
    });
    await mount(
      <LocationProbe>
        <AppRoutes />
      </LocationProbe>,
      { hooksConfig: { route: '/decks' } },
    );
    await page.getByTestId('user-menu-button').click();
    await expect(page.getByTestId('user-menu-panel')).toBeVisible();
  });

  test('opening the user menu moves focus to Profile, which goes to /profile', async ({ page }) => {
    await expect(page.getByTestId('user-menu-profile')).toBeFocused();

    await page.getByTestId('user-menu-profile').click();

    await expect(page.getByTestId('location')).toHaveText('/profile');
    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
  });

  test('escape closes the user menu and returns focus to its button', async ({ page }) => {
    await page.keyboard.press('Escape');

    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
    await expect(page.getByTestId('user-menu-button')).toBeFocused();
    await expect(page.getByTestId('user-menu-button')).toHaveAttribute('aria-expanded', 'false');
  });

  test('a click inside the user menu keeps it open and a click outside closes it', async ({
    page,
  }) => {
    await page.getByTestId('user-menu-panel').getByText(me.email).click();
    await expect(page.getByTestId('user-menu-panel')).toBeVisible();

    await page.locator('main').click({ position: { x: 4, y: 4 } });

    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
  });

  test('tabbing out of the user menu closes it', async ({ page }) => {
    await page.keyboard.press('Shift+Tab');
    await expect(page.getByTestId('user-menu-button')).toBeFocused();
    await expect(page.getByTestId('user-menu-panel')).toBeVisible();

    await page.keyboard.press('Tab');
    await expect(page.getByTestId('user-menu-profile')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('user-menu-signout')).toBeFocused();
    await page.keyboard.press('Tab');

    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
  });
});

test('user menu button shows the avatar and takes a name saved on the profile page', async ({
  mount,
  page,
}) => {
  const noPicture = { ...me, avatar: { ...me.avatar, pictureUrl: null } };
  await stubApi(page, { '/api/me': { json: noPicture }, '/api/decks': { json: flatLibrary } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
  await expect(page.getByTestId('user-menu-avatar-initials')).toHaveText(me.avatar.initials);
  await expect(page.getByTestId('user-menu-avatar')).toHaveAttribute(
    'data-colour',
    me.avatar.colour,
  );

  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('slideworks:profile-saved', {
        detail: {
          name: 'Quinn Ames',
          avatar: { initials: 'QA', colour: 'pink', pictureUrl: null },
        },
      }),
    ),
  );

  await expect(page.getByTestId('user-menu-avatar-initials')).toHaveText('QA');
  await expect(page.getByTestId('user-menu-avatar')).toHaveAttribute('data-colour', 'pink');
  await expect(page.getByTestId('user-menu-button')).toHaveAttribute(
    'aria-label',
    'Account: Quinn Ames',
  );
});

test('screenshot: the menu open on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const admin = {
    ...me,
    name: 'Maximiliane Vanderbergen-Oyelaran',
    isAdmin: true,
    pendingRequests: 3,
    avatar: { ...me.avatar, pictureUrl: null },
  };
  await stubApi(page, {
    '/api/me': { json: admin },
    '/api/decks': { json: { ...flatLibrary, decks: [], sharedWithMe: [] } },
    '/api/signin/options': { json: { google: true } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
  await expect(page.getByTestId('decks-empty')).toBeVisible();

  await page.getByTestId('user-menu-button').click();
  await expect(page.getByTestId('user-menu-signout')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('user-menu-phone.png');
});

type Mount = (component: React.ReactElement, options: object) => Promise<unknown>;

test.describe('signing out with unsaved text', () => {
  test.use(PHONE);

  async function typeThenSignOut(mount: Mount, page: Page, status: number, held?: Promise<void>) {
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/signin/options': { json: { google: true } },
    });
    const signOuts: string[] = [];
    await page.route('**/api/signout', async (route) => {
      signOuts.push(route.request().method());
      await held;
      await route.fulfill({ status, json: {} });
    });
    await mount(<SignOutHarness />, { hooksConfig: { route: '/edit' } });
    await page.getByLabel('Name').pressSequentially('Quarterly');
    await page.getByTestId('user-menu-button').click();
    await page.getByTestId('user-menu-signout').click();
    return signOuts;
  }

  test('SignOut_WithUnsavedText_ShouldAskBeforeSigningOut', async ({ mount, page }) => {
    const signOuts = await typeThenSignOut(mount, page, 204);

    await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
    expect(signOuts).toEqual([]);

    await page.getByTestId('leave-go').click();

    await expect(page.getByTestId('location')).toHaveText('/signin');
    expect(signOuts).toEqual(['POST']);
  });

  test('SignOut_WhenStaying_ShouldKeepTheSession', async ({ mount, page }) => {
    const signOuts = await typeThenSignOut(mount, page, 204);

    await page.getByTestId('leave-stay').click();

    await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
    await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
    await expect(page.getByTestId('user-menu-button')).toBeFocused();
    await expect(page.getByTestId('location')).toHaveText('/edit');
    await expect(page.getByLabel('Name')).toHaveValue('Quarterly');
    expect(signOuts).toEqual([]);
  });

  test('SignOut_WhenTheCallFails_ShouldAskAgain', async ({ mount, page }) => {
    await typeThenSignOut(mount, page, 500);

    await page.getByTestId('leave-go').click();

    await expect(page.getByTestId('user-menu-error')).toHaveText('Couldn’t sign out. Try again.');
    await expect(page.getByTestId('user-menu-error')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('user-menu-signout')).toBeFocused();
    const asked = page.waitForEvent('dialog');
    // A page that stays takes no notice, so this is not waited for.
    void page.evaluate(() => window.location.reload()).catch(() => {});
    const dialog = await asked;
    expect(dialog.type()).toBe('beforeunload');
    await dialog.dismiss();
  });

  test('SignOut_WhenStayingOnThePageAfterTheSessionEnded_ShouldStayUsable', async ({
    mount,
    page,
  }) => {
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/signin/options': { json: { google: true } },
    });
    await page.route('**/api/signout', async (route) => {
      await held;
      await route.fulfill({ status: 204 });
    });
    await mount(<SignOutHarness />, { hooksConfig: { route: '/edit' } });
    await page.getByTestId('user-menu-button').click();
    await page.getByTestId('user-menu-signout').click();
    await page.getByLabel('Name').pressSequentially('Quarterly');
    answer();

    await page.getByTestId('leave-stay').click();
    await page.getByTestId('user-menu-button').click();

    const signOut = page.getByTestId('user-menu-signout');
    await expect(signOut).toHaveAttribute('aria-disabled', 'false');
    await expect(signOut).toHaveAttribute('aria-busy', 'false');
  });

  test('SignOut_WhenAlreadySigningOut_ShouldIgnoreASecondTap', async ({ mount, page }) => {
    let answer = () => {};
    const held = new Promise<void>((done) => (answer = done));
    const signOuts = await typeThenSignOut(mount, page, 500, held);
    await page.getByTestId('leave-go').click();
    await expect(page.getByTestId('user-menu-button')).toBeFocused();

    await page.getByTestId('user-menu-button').click();
    const signOut = page.getByTestId('user-menu-signout');
    await expect(signOut).toHaveAttribute('aria-busy', 'true');
    // Playwright waits out aria-disabled, so the tap is sent past that wait.
    await signOut.click({ force: true });

    await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
    expect(signOuts).toEqual(['POST']);
    answer();
    await expect(page.getByTestId('user-menu-error')).toBeVisible();
  });
});
