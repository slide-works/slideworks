import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { me, profile } from '../test-support/fixtures/screens';
import { PHONE, expectTouchSize } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';

const route = { hooksConfig: { route: '/profile' } };

test('profile page renders the three panels from the profile', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('profile-identity-panel')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await expect(page.getByTestId('profile-name-input')).toHaveValue(profile.identity.name);
  // One avatar in the panel, beside the swatches.
  await expect(page.getByTestId('profile-photo-avatar')).toHaveCount(1);
  await expect(page.getByTestId('profile-avatar')).toHaveCount(0);
  await expect(page.getByTestId('profile-email')).toHaveText(profile.identity.email);
  await expect(page.getByTestId('profile-photo-source')).toContainText(
    'Showing your uploaded photo.',
  );
  await expect(page.getByTestId('profile-account-panel')).toBeVisible();
  await expect(page.getByTestId('profile-time-zone-select')).toHaveValue('Europe/London');
  await expect(page.getByTestId('profile-agents')).toBeVisible();
  await expect(page.getByTestId('profile-agent')).toHaveCount(2);
  await expect(page.getByTestId('profile-agent-connected').nth(1)).toHaveText('Unknown');
  await expect(page.getByTestId('profile-agent-name').first()).toHaveText('Claude');
});

test('profile page shows Admin and the admin link for an admin', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('profile-access').locator('.pill')).toHaveText([
    'Approved',
    'Admin',
  ]);
  await expect(page.getByTestId('profile-admin-link')).toHaveAttribute('href', '/admin/users');
});

test('profile page shows neither Admin nor the admin link for a non-admin', async ({
  mount,
  page,
}) => {
  const member = { ...profile, account: { ...profile.account, isAdmin: false } };
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: member } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('profile-access')).toHaveText('Approved');
  await expect(page.getByTestId('profile-admin-link')).toHaveCount(0);
});

test('profile page shows the server message when the profile fails to load', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/me/profile': { status: 500, json: { error: 'Something went wrong' } },
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('profile-error')).toHaveText('Something went wrong');
});

test.describe('ProfilePage', () => {
  test('shows the devices panel beside agents', async ({ mount, page }) => {
    await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId('profile-agents')).toBeVisible();
    await expect(page.getByTestId('profile-devices')).toBeVisible();
    await expect(
      page.getByTestId('profile-agents').locator('+ [data-testid="profile-devices"]'),
    ).toHaveCount(1);
    await expect(page.getByTestId('profile-device-name')).toHaveText(
      profile.devices[0]!.deviceName,
    );
  });
});

test('screenshot: profile page', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const view = {
    ...profile,
    devices: [
      ...profile.devices,
      {
        ...profile.devices[0]!,
        id: '5b2a1c9d-3e4f-4a6b-9c8d-7e6f5a4b3c2d',
        deviceName: 'Maximiliane\u2019s work laptop in the fourth floor meeting room',
        signedInLabel: '3 weeks ago',
        lastUsedLabel: 'Yesterday',
      },
    ],
  };
  await stubApi(page, {
    '/api/me': { json: { ...me, avatar: { ...me.avatar, pictureUrl: null } } },
    '/api/me/profile': { json: view },
  });
  await page.route('**/api/people/*/photo/*', (request) =>
    request.fulfill({
      path: 'src/test-support/fixtures/sample-image.png',
      contentType: 'image/png',
    }),
  );
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('profile-device-name')).toHaveCount(2);
  await expect(page.getByTestId('profile-agent')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('profile-page.png', { fullPage: true });
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Manage people is big enough for a finger', async ({ mount, page }) => {
    await stubApi(page, {
      '/api/me': { json: { ...me, isAdmin: true } },
      '/api/me/profile': {
        json: {
          ...profile,
          account: { ...profile.account, isAdmin: true, adminUrl: '/admin/users' },
        },
      },
    });
    await mount(<AppRoutes />, { hooksConfig: { route: '/profile' } });
    await expectTouchSize(page.getByTestId('profile-admin-link'));
  });
});
