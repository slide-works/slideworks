import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { guestView } from '../../test-support/fixtures/guestStates';
import { deckPlay } from '../../test-support/fixtures/screens';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { JoinProvider } from '../../slides/JoinContext';
import { CaptionsLayer } from './CaptionsLayer';
import { ScreenCaptionsLive } from './ScreenCaptionsLive';

// The real provider over the stub hub: it watches the deck's audience and feeds the captions layer.
const deckId = deckPlay.id;
const liveJoin = { ...deckPlay.join, live: true };

async function stubLive(page: Page) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', async (request) => {
    await request.fulfill({
      json: {
        sessionId: 'session-1',
        code: liveJoin.code,
        codeLabel: liveJoin.codeLabel,
        joinUrl: liveJoin.joinUrl,
        hostLabel: liveJoin.hostLabel,
        live: true,
        joinedCount: 41,
        joinBar: false,
      },
    });
  });
  return hub;
}

const screen = (owner: boolean) => (
  <JoinProvider deckId={deckId} join={liveJoin} owner={owner}>
    <ScreenCaptionsLive deckId={deckId} owner={owner}>
      <CaptionsLayer enabled />
    </ScreenCaptionsLive>
  </JoinProvider>
);

test('ScreenCaptionsLive_WhenFinalsArriveWhileLive_ShouldShowThem', async ({ mount, page }) => {
  const hub = await stubLive(page);
  await mount(screen(true));
  await expect.poll(() => hub.watches).toContain(deckId);

  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', { state: 'live', pausedBy: null, speakerName: 'Sam' }),
  );
  hub.pushAudienceEvent(
    captionLine('finalTranslated', { seq: 1, lang: 'en', from: 'en', text: 'Hello room.' }),
  );

  await expect(page.getByTestId(IDS.screenLine)).toHaveText(['Hello room.']);

  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', { state: 'off', pausedBy: null, speakerName: null }),
  );
  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('ScreenCaptionsLive_WhenViewerIsNotOwner_ShouldWatchNothing', async ({ mount, page }) => {
  const hub = await stubLive(page);
  await mount(screen(false));

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
  expect(hub.watches).toEqual([]);
});

test('ScreenCaptionsLive_WhenTheHubReconnects_ShouldWatchAgainAndClearOnTheCatchUp', async ({
  mount,
  page,
}) => {
  const hub = await stubLive(page);
  await mount(screen(true));
  // Two watchers per connection, one call each: the live session (the joined count, for the owner) and the captions screen.
  const watchers = 2;
  await expect.poll(() => hub.watches).toEqual(Array(watchers).fill(deckId));
  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', { state: 'live', pausedBy: null, speakerName: 'Sam' }),
  );
  hub.pushAudienceEvent(
    captionLine('finalTranslated', { seq: 1, lang: 'en', from: 'en', text: 'Hello room.' }),
  );
  await expect(page.getByTestId(IDS.screenLine)).toHaveText(['Hello room.']);

  hub.drop();

  // The hub forgot the watch group, so each watcher watches again, once; the catch-up it sends says the room is off now.
  await expect.poll(() => hub.watches).toEqual(Array(watchers * 2).fill(deckId));
  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', { state: 'off', pausedBy: null, speakerName: null }),
  );
  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});
