import { test, expect } from '@playwright/experimental-ct-react';
import type { Page, Route } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { ProfileView } from '../../api/profile';
import { me, profile } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';

const route = { hooksConfig: { route: '/profile' } };
const pixel = profile.devices[0]!;
const iphone = { ...pixel, id: '6b1f3c2e-8a4d-4e5f-9c7b-2d1e0f3a4b5c', deviceName: "Sam's iPhone" };
const twoPhones: ProfileView = { ...profile, devices: [pixel, iphone] };
const deviceUrl = (id: string) => `**/api/auth/device-sessions/${id}`;

async function showProfile(page: Page, view: ProfileView) {
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: view } });
}

// Records each revoke and answers it with the given handler.
async function recordRevokes(page: Page, answer: (r: Route) => Promise<void>) {
  const calls: string[] = [];
  await page.route('**/api/auth/device-sessions/*', (r) => {
    calls.push(`${r.request().method()} ${new URL(r.request().url()).pathname}`);
    return answer(r);
  });
  return calls;
}

test.describe('DevicesPanel', () => {
  test('lists devices with labels', async ({ mount, page }) => {
    await showProfile(page, twoPhones);
    await mount(<AppRoutes />, route);

    const rows = page.getByTestId('profile-device');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0).getByTestId('profile-device-name')).toHaveText('Pixel 9');
    await expect(rows.nth(0).getByTestId('profile-device-signed-in')).toHaveText(
      `Signed in ${pixel.signedInLabel}`,
    );
    await expect(rows.nth(0).getByTestId('profile-device-last-used')).toHaveText(
      `Last used ${pixel.lastUsedLabel}`,
    );
    await expect(rows.nth(1).getByTestId('profile-device-name')).toHaveText("Sam's iPhone");
    await expect(page.getByRole('button', { name: 'Sign out Pixel 9' })).toBeVisible();
    await expect(page.getByRole('button', { name: "Sign out Sam's iPhone" })).toBeVisible();
    await expect(page.getByTestId('profile-devices-empty')).toHaveCount(0);
  });

  test('sign out asks first, revokes, and moves focus', async ({ mount, page }) => {
    await showProfile(page, twoPhones);
    const calls = await recordRevokes(page, (r) => r.fulfill({ status: 204 }));
    await mount(<AppRoutes />, route);

    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();
    const dialog = page.getByTestId('profile-device-dialog');
    await expect(dialog).toContainText('Sign out Pixel 9?');
    await expect(dialog).toContainText('The app will need to sign in again.');
    expect(calls).toEqual([]);

    await expect(dialog.getByTestId('profile-device-confirm')).toHaveClass(/\bbtn-danger\b/);
    await dialog.getByTestId('profile-device-confirm').click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('profile-device')).toHaveCount(1);
    await expect(page.getByRole('button', { name: "Sign out Sam's iPhone" })).toBeFocused();
    expect(calls).toEqual([`DELETE /api/auth/device-sessions/${pixel.id}`]);

    await page.getByRole('button', { name: "Sign out Sam's iPhone" }).click();
    await page.getByTestId('profile-device-confirm').click();

    await expect(page.getByTestId('profile-device')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Signed-in devices' })).toBeFocused();
    expect(calls).toEqual([
      `DELETE /api/auth/device-sessions/${pixel.id}`,
      `DELETE /api/auth/device-sessions/${iphone.id}`,
    ]);
  });

  test('cancel closes the question, keeps the row and sends nothing', async ({ mount, page }) => {
    await showProfile(page, profile);
    const calls = await recordRevokes(page, (r) => r.fulfill({ status: 204 }));
    await mount(<AppRoutes />, route);
    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();

    await page.getByRole('button', { name: 'Cancel signing out Pixel 9' }).click();

    await expect(page.getByTestId('profile-device-dialog')).toHaveCount(0);
    await expect(page.getByTestId('profile-device')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Sign out Pixel 9' })).toBeFocused();
    expect(calls).toEqual([]);
  });

  test('dialog is inert while signing out', async ({ mount, page }) => {
    await showProfile(page, profile);
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const calls = await recordRevokes(page, async (r) => {
      await held;
      await r.fulfill({ status: 204 });
    });
    await mount(<AppRoutes />, route);
    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();
    const dialog = page.getByTestId('profile-device-dialog');

    await dialog.getByTestId('profile-device-confirm').click();
    await dialog.getByTestId('profile-device-confirm').click({ force: true });

    await expect(dialog.getByTestId('profile-device-confirm')).toBeDisabled();
    await expect(dialog.getByTestId('profile-device-cancel')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    expect(calls).toHaveLength(1);

    release();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('profile-device')).toHaveCount(0);
    expect(calls).toHaveLength(1);
  });

  test('empty state', async ({ mount, page }) => {
    await showProfile(page, { ...profile, devices: [] });
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId('profile-devices-empty')).toHaveText('No phones are signed in.');
    await expect(page.getByTestId('profile-device')).toHaveCount(0);
  });

  test('already signed out removes the row and moves focus', async ({ mount, page }) => {
    await showProfile(page, twoPhones);
    await page.route(deviceUrl(pixel.id), (r) =>
      r.fulfill({ status: 404, json: { error: 'Not found' } }),
    );
    await mount(<AppRoutes />, route);
    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();

    await page.getByTestId('profile-device-confirm').click();

    await expect(page.getByTestId('profile-device-dialog')).toHaveCount(0);
    await expect(page.getByTestId('profile-devices-error')).toHaveCount(0);
    await expect(page.getByTestId('profile-device')).toHaveCount(1);
    await expect(page.getByRole('button', { name: "Sign out Sam's iPhone" })).toBeFocused();
  });

  test('failed revoke keeps the row and says so', async ({ mount, page }) => {
    await showProfile(page, profile);
    await page.route(deviceUrl(pixel.id), (r) =>
      r.fulfill({ status: 500, json: { error: 'Server error' } }),
    );
    await mount(<AppRoutes />, route);
    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();

    await page.getByTestId('profile-device-confirm').click();

    await expect(page.getByTestId('profile-devices-error')).toHaveText(
      "Couldn't sign out Pixel 9. Try again.",
    );
    await expect(page.getByTestId('profile-device-dialog')).toHaveCount(0);
    await expect(page.getByTestId('profile-device')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Sign out Pixel 9' })).toBeFocused();
  });

  test('screenshot: the sign-out question', async ({ mount, page }) => {
    await showProfile(page, twoPhones);
    await mount(<AppRoutes />, route);
    await page.getByRole('button', { name: 'Sign out Pixel 9' }).click();
    await expect(page.getByTestId('profile-device-dialog')).toBeVisible();

    await expect(page).toHaveScreenshot('profile-devices-sign-out.png', { maxDiffPixels: 200 });
  });
});

test('at 360 px with 200% text a device name keeps most of the panel', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/profile' } });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });

  const name = (await page.getByTestId('profile-device-name').first().boundingBox())!;
  expect(name.width).toBeGreaterThan(150);
});
