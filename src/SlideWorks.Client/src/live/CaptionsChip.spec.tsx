import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { JoinProvider } from '../slides/JoinContext';
import { captionsState } from '../test-support/fixtures/captions';
import { guestView } from '../test-support/fixtures/guestStates';
import { deckPlay } from '../test-support/fixtures/screens';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { CaptionsChip } from './CaptionsChip';
import type { LiveView } from './liveView';

const open: LiveView = {
  sessionId: 'session-1',
  code: deckPlay.join.code,
  codeLabel: deckPlay.join.codeLabel,
  joinUrl: deckPlay.join.joinUrl,
  hostLabel: deckPlay.join.hostLabel,
  live: true,
  joinedCount: 0,
  joinBar: false,
  captions: true,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
};

// The chip under a live session for the deck's owner, with the hub stubbed so a test pushes captionsState events.
async function mountChip(mount: (c: React.JSX.Element) => Promise<unknown>, page: Page) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route(`**/api/decks/${deckPlay.id}/live`, (route) => route.fulfill({ json: open }));
  await mount(
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live: true }} owner>
      <div style={{ background: '#05070d', padding: 12 }}>
        <CaptionsChip />
      </div>
    </JoinProvider>,
  );
  await expect.poll(() => hub.watches).toEqual([deckPlay.id]);
  return hub;
}

const chipText = (page: Page) => page.getByTestId(CAPTIONS_TEST_IDS.ccChipState);

test('CaptionsChip_WhenOff_ShouldRenderNothing', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toHaveCount(0);
  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', {
      state: 'off',
      pausedBy: null,
      listening: [],
      speakerName: null,
    }),
  );
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toHaveCount(0);
});

test('CaptionsChip_WhenLive_ShouldNameTheLanguagesAndThePhone', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  await expect(chipText(page)).toHaveText("Subtitles · EN + ไทย · Sam Lee's phone");
});

test('CaptionsChip_WhenPausedBySpeaker_ShouldSaySubtitlesPaused', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { pausedBy: 'speaker' }));
  await expect(chipText(page)).toHaveText('Subtitles paused');
});

test('CaptionsChip_WhenPausedLeftApp_ShouldSayLeftTheApp', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('pausedLeftApp'));
  await expect(chipText(page)).toHaveText('Paused · Sam Lee left the app');
});

test('CaptionsChip_WhenPausedHandedOver_ShouldSayControlMoved', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('pausedHandedOver'));
  await expect(chipText(page)).toHaveText('Paused · control moved to Sam Lee');
});

test('CaptionsChip_WhenReconnecting_ShouldSayPhoneOffline', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('reconnecting'));
  await expect(chipText(page)).toHaveText('Phone offline · catching up');
});

test('CaptionsChip_WhenLive_ShouldKeepTheFullTextAsItsNameAndTitle', async ({ mount, page }) => {
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  const chip = page.getByTestId(CAPTIONS_TEST_IDS.ccChip);
  await expect(chip).toHaveAttribute('aria-label', "Subtitles · EN + ไทย · Sam Lee's phone");
  await expect(chip).toHaveAttribute('title', "Subtitles · EN + ไทย · Sam Lee's phone");
  await expect(page.getByTestId('captions-cc-chip-short')).toHaveText('EN + ไทย');
});

test('CaptionsChip_WhenALanguageIsNotInTheCatalogue_ShouldThrowNotShowTheRawCode', async ({
  mount,
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const hub = await mountChip(mount, page);
  hub.pushAudienceEvent(
    captionsState('pausedLeftApp', { state: 'live', pausedBy: null, listening: ['en', 'xx'] }),
  );
  await expect
    .poll(() => errors.join('\n'))
    .toContain('Caption language "xx" is not in the language catalogue');
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toHaveCount(0);
});

test.describe('screenshot', () => {
  test.use({ colorScheme: 'light' });

  test('CaptionsChip screenshot live', async ({ mount, page }) => {
    const hub = await mountChip(mount, page);
    hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
    await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toBeVisible();
    await expect(page.getByTestId(CAPTIONS_TEST_IDS.ccChip)).toHaveScreenshot(
      'captions-chip-live.png',
    );
  });
});
