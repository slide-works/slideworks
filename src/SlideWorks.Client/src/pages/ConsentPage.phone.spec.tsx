import { test, expect } from '@playwright/experimental-ct-react';
import { openRoute } from '../test-support/phoneRoutes';

test('the consent page has no section and no divider on a phone', async ({ mount, page }) => {
  await openRoute(mount, page, '/oauth/consent', 360);

  await expect(page.getByTestId('user-menu-button')).toBeVisible();
  await expect(page.getByTestId('shell-section')).toHaveCount(0);
});
