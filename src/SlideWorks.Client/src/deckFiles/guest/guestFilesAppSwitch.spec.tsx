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

const [WORKSHEET, BUDGET] = deckFiles.audienceFiles as [AudienceFile, AudienceFile];

async function follow(page: Page, mount: Mount, files: AudienceFile[] = [WORKSHEET]) {
  const view = guestView('live');
  // No questions, so the bar goes with the last file and GuestTabs has its own marker.
  let state: AudienceState = { ...view.state, room: qaRoom('off'), files };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  // The first file is taken away.
  return () => {
    const left = files.slice(1);
    state = { ...state, seq: state.seq + 1, files: left.length ? left : undefined };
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
  // Proof that the window's focus really went: the focused element hears a blur and stays the focused element. The
  // listener is on before the window goes: minimising is asked for on another session, which could overtake it.
  const blurred = await page.evaluateHandle(() => {
    const heard = { keptFocus: false };
    const target = document.activeElement!;
    target.addEventListener('blur', () => (heard.keptFocus = document.activeElement === target), {
      once: true,
    });
    return heard;
  });
  await show('minimized');
  await expect.poll(() => blurred.evaluate((heard) => heard.keptFocus)).toBe(true);
  await meanwhile();
  await show('normal');
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await session.detach();
}

test('an app switch keeps the card’s focus for when its row has gone', async ({ mount, page }) => {
  const takeAway = await follow(page, mount);
  const card = page.getByTestId(FILES.card);
  await card.getByTestId(FILES.get).focus();

  await switchAway(page, async () => {
    takeAway();
    await expect(card).toHaveCount(0);
  });

  await expect(page.getByTestId(FILES.slideStart)).toBeFocused();
});

// A second file stays, so the tab stays and only the list's own rule can move the focus.
test('an app switch keeps the tab’s focus for when its row has gone', async ({ mount, page }) => {
  const takeAway = await follow(page, mount, [WORKSHEET, BUDGET]);
  await page.getByTestId(FILES.tab).click();
  const gets = page.getByTestId(FILES.panel).getByTestId(FILES.get);
  await gets.first().focus();

  await switchAway(page, async () => {
    takeAway();
    await expect(gets).toHaveCount(1);
  });

  await expect(gets).toBeFocused();
});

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
    // With its only file gone the card, or the whole Files tab, goes, and a Slide marker takes the focus.
    takeAway();
    const marker = page.getByTestId(FILES.slideStart);
    await expect(marker).toBeFocused();

    await switchAway(page, async () => {});

    await expect(marker).toBeFocused();
  });
}
