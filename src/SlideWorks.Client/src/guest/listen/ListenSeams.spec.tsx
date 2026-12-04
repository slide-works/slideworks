import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { appPosts, installAppBridge, sendListenState } from '../../test-support/listen/appBridge';
import { GuestFollowingHarness } from '../../test-support/listen/GuestFollowingHarness';
import {
  WebListenHarness,
  type ListenTestHandle,
} from '../../test-support/listen/WebListenHarness';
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

// The real pair for the web controller: the provider, the strip's mount for each status, and the hub call the page makes.
// The test reads the fakes the harness keeps on window.
const calls = (page: Page): Promise<boolean[]> =>
  page.evaluate(
    () => (window as unknown as { __listenTest: ListenTestHandle }).__listenTest.setListeningCalls,
  );
const line = captionLine('finalTranslated', { seq: 7, lang: 'th', from: 'en' });

test('ListenSeams_WhenWebListeningRuns_ShouldMountTheListeningStripForEachStatusAndCallSetListening', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mount(<WebListenHarness />);
  const status = page.getByTestId('harness-status');
  // off: the reading strip.
  await expect(status).toHaveText('off');
  await expect(page.getByTestId(CAPTIONS.guestStrip)).toBeVisible();
  await page.evaluate((l) => {
    (window as unknown as { __listenTest: ListenTestHandle }).__listenTest.emit(l);
  }, line);
  await expect(page.getByTestId(CAPTIONS.guestLine)).toHaveCount(1);

  // listening: setListening(true) reached the page's prop, and the reading lines make way for the listening strip.
  await page.getByTestId('harness-open').click();
  await page.getByTestId('harness-start').click();
  await expect(status).toHaveText('listening');
  await expect(page.getByTestId(CAPTIONS.guestLine)).toHaveCount(0);
  expect(await calls(page)).toEqual([true]);

  // resumable: the browser refused to speak; the reading strip comes back with Resume in Listen's place (design
  // panel 7, D12) and the hub is told false.
  await page.evaluate((l) => {
    const t = (window as unknown as { __listenTest: ListenTestHandle }).__listenTest;
    t.emit({ ...l, seq: 8 });
    t.engine.spoken.at(-1)!.on.fail('notAllowed');
  }, line);
  await expect(status).toHaveText('resumable');
  await expect(page.getByTestId(LISTEN_TEST_IDS.resume)).toBeVisible();
  await expect(page.getByTestId(CAPTIONS.guestLine).first()).toBeVisible();
  expect(await calls(page)).toEqual([true, false]);

  // noVoice: a fresh start whose first line has no voice falls back to the reading strip.
  await page.getByTestId('harness-start').click();
  await expect(status).toHaveText('listening');
  const spokenCount = () =>
    page.evaluate(
      () =>
        (window as unknown as { __listenTest: ListenTestHandle }).__listenTest.engine.spoken.length,
    );
  const before = await spokenCount();
  await page.evaluate((l) => {
    (window as unknown as { __listenTest: ListenTestHandle }).__listenTest.emit({ ...l, seq: 9 });
  }, line);
  // The engine settles after a cancel before the next line is spoken.
  await expect.poll(spokenCount).toBe(before + 1);
  await page.evaluate(() => {
    const t = (window as unknown as { __listenTest: ListenTestHandle }).__listenTest;
    t.engine.spoken.at(-1)!.on.fail('noVoice');
  });
  await expect(status).toHaveText('noVoice');
  await expect(page.getByTestId(CAPTIONS.guestStrip)).toBeVisible();
});
