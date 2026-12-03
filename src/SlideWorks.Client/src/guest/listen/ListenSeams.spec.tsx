import { test, expect } from '@playwright/experimental-ct-react';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { appPosts, installAppBridge, sendListenState } from '../../test-support/listen/appBridge';
import { GuestFollowingHarness } from '../../test-support/listen/GuestFollowingHarness';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../../captions/testIds';
import { LISTEN_TEST_IDS } from './testIds';

const view = guestView('live');
const live = captionsState('pausedLeftApp', { state: 'live', pausedBy: null });

test('ListenSeams_WhenGuestPageMounts_ShouldRenderWithoutListenUi', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installAppBridge(page);
  await mount(
    <GuestFollowingHarness
      view={view}
      status="live"
      captionsState={live}
      lines={[captionLine('finalTranslated')]}
    />,
  );
  // The real provider is mounted: it tells the app the page has joined, and the app's state reaches the strip.
  await expect
    .poll(() => appPosts(page))
    .toContainEqual(expect.objectContaining({ type: 'guestReady' }));
  await expect(page.getByTestId(CAPTIONS.guestLine)).toBeVisible();
  await sendListenState(page, 'listening');
  await expect(page.getByTestId(CAPTIONS.guestLine)).toHaveCount(0);
  for (const id of Object.values(LISTEN_TEST_IDS)) {
    await expect(page.getByTestId(id)).toHaveCount(0);
  }
});
