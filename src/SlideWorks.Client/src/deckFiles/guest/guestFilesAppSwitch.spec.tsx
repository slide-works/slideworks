import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { AudienceFile, AudienceState } from '../../guest/audienceEvents';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import { qaRoom } from '../../test-support/fixtures/qaStates';
import { deckFiles } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { GUEST_FILE_TEST_IDS as FILES } from './testIds';

// A guest who goes to another app or tab (Get opens the file, so they often do) and comes back finds the focus still on
// the screen, whatever happened meanwhile. Playwright keeps every page focused; with that off, minimising the window
// takes the focus as an app switch does.
test.use({ viewport: { width: 360, height: 740 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const [WORKSHEET] = deckFiles.audienceFiles as [AudienceFile];

async function follow(page: Page, mount: Mount) {
  const view = guestView('live');
  // No questions, so the bar goes with the last file and GuestTabs has its own marker.
  let state: AudienceState = { ...view.state, room: qaRoom('off'), files: [WORKSHEET] };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  // The file is taken away, so nothing of the files is left.
  return () => {
    state = { ...state, seq: state.seq + 1, files: undefined };
    hub.pushAudienceEvent(state);
  };
}

// Leaves the app and comes back; `meanwhile` runs while away.
async function switchAway(page: Page, meanwhile: () => Promise<void>) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
  const { windowId } = await session.send('Browser.getWindowForTarget');
  const show = (windowState: 'minimized' | 'normal') =>
    session.send('Browser.setWindowBounds', { windowId, bounds: { windowState } });
  // Proof that the window's focus really went: the focused element hears a blur and stays the focused element.
  const blurred = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const target = document.activeElement!;
        target.addEventListener('blur', () => resolve(document.activeElement === target), {
          once: true,
        });
      }),
  );
  await show('minimized');
  expect(await blurred).toBe(true);
  await meanwhile();
  await show('normal');
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await session.detach();
}

for (const where of ['card', 'panel'] as const) {
  test(`an app switch keeps the ${where}’s focus for when its row has gone`, async ({
    mount,
    page,
  }) => {
    const takeAway = await follow(page, mount);
    if (where === 'panel') await page.getByTestId(FILES.tab).click();
    const box = page.getByTestId(where === 'card' ? FILES.card : FILES.panel);
    await box.getByTestId(FILES.get).focus();

    await switchAway(page, async () => {
      takeAway();
      await expect(box).toHaveCount(0);
    });

    // The card's own marker, or GuestTabs' when the Files tab goes with the last file.
    await expect(page.getByTestId(FILES.slideStart)).toBeFocused();
  });
}

for (const where of ['card', 'panel'] as const) {
  test(`an app switch leaves the ${where === 'card' ? 'card' : 'tabs'}’ Slide marker where it is`, async ({
    mount,
    page,
  }) => {
    const takeAway = await follow(page, mount);
    if (where === 'panel') await page.getByTestId(FILES.tab).click();
    await page
      .getByTestId(where === 'card' ? FILES.card : FILES.panel)
      .getByTestId(FILES.get)
      .focus();
    takeAway();
    const marker = page.getByTestId(FILES.slideStart);
    await expect(marker).toBeFocused();

    await switchAway(page, async () => {});

    await expect(marker).toBeFocused();
  });
}
