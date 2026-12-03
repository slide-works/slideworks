import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { GUEST_TEST_IDS } from '../testIds';
import { LISTEN_TEST_IDS } from './testIds';

const view = guestView('live');

test('ListenSeams_WhenGuestPageMounts_ShouldRenderWithoutListenUi', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await stubDeckHub(page, { audience: { state: view.state } });
  await stubApi(page, { '/api/join/482913': { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
  for (const id of Object.values(LISTEN_TEST_IDS)) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
});
