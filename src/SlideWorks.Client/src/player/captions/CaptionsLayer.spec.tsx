import { test, expect } from '@playwright/experimental-ct-react';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import type { CaptionFeed } from '../../captions/captionFeed';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { deckPlay } from '../../test-support/fixtures/screens';
import { mountPlayer } from '../../test-support/mountPlayer';
import { stubApi } from '../../test-support/stubApi';
import { JoinProvider } from '../../slides/JoinContext';
import type { DeckPlayView } from '../../api/types';
import { Player } from '../Player';
import { ScreenCaptionsFixture } from './ScreenCaptionsFixture';

// The captions bar over the big screen (SW-884 D18, D31), through the fixture provider.
test.use({ viewport: { width: 1920, height: 1080 } });

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

const live = captionsState('pausedLeftApp', { state: 'live', pausedBy: null, speakerName: 'Sam' });
const feedOf = (state: CaptionFeed['state']): CaptionFeed => ({
  state,
  lines: [
    captionLine('finalTranslated', { seq: 1, lang: 'en', from: 'en', text: 'Welcome, everyone.' }),
    captionLine('finalTranslated', { seq: 2, lang: 'en', from: 'en', text: 'Let us begin.' }),
  ],
  partial: null,
});

const deckWith = (captions: boolean, joinBar = false): DeckPlayView => ({
  ...deckPlay,
  look: { ...deckPlay.look, captions, joinBar },
});

const screen = (deck: DeckPlayView, feed: CaptionFeed | null) => (
  <JoinProvider deckId={deck.id} join={{ ...deck.join, live: true }} owner={false}>
    <ScreenCaptionsFixture feed={feed}>
      <Player deck={deck} />
    </ScreenCaptionsFixture>
  </JoinProvider>
);

test('CaptionsLayer_WhenLookCaptionsOn_ShouldShowHeardFinals', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true), feedOf(live)));

  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId(IDS.screenLine)).toHaveText([
    'Welcome, everyone.',
    'Let us begin.',
  ]);
});

test('CaptionsLayer_WhenScreenShowsThai_ShouldMarkEachLineWithItsLanguage', async ({
  mount,
  page,
}) => {
  const thai: CaptionFeed = {
    state: live,
    lines: [
      captionLine('finalTranslated', { seq: 1, lang: 'th', from: 'en', text: 'ยินดีต้อนรับทุกคน' }),
    ],
    partial: null,
  };
  await mountPlayer(mount, page, screen(deckWith(true), thai));

  await expect(page.getByTestId(IDS.screenLine)).toHaveText(['ยินดีต้อนรับทุกคน']);
  await expect(page.getByTestId(IDS.screenLine)).toHaveAttribute('lang', 'th');
});

test('CaptionsLayer_WhenALineIsBeingSpoken_ShouldShowTheLastFinalAndThePartialUnderIt', async ({
  mount,
  page,
}) => {
  const partial = captionLine('partial', { seq: 3, lang: 'en', from: 'en', text: 'And now the' });
  await mountPlayer(mount, page, screen(deckWith(true), { ...feedOf(live), partial }));

  await expect(page.getByTestId(IDS.screenLine)).toHaveText(['Let us begin.']);
  await expect(page.getByTestId(IDS.screenPartial)).toHaveText('And now the');
  await expect(page.getByTestId(IDS.screenPartial)).toHaveAttribute('lang', 'en');
});

test('CaptionsLayer_WhenOnlyALineIsBeingSpoken_ShouldShowIt', async ({ mount, page }) => {
  const partial = captionLine('partial', { seq: 1, lang: 'en', from: 'en', text: 'Welcome' });
  await mountPlayer(mount, page, screen(deckWith(true), { state: live, lines: [], partial }));

  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId(IDS.screenLine)).toHaveCount(0);
  await expect(page.getByTestId(IDS.screenPartial)).toHaveText('Welcome');
});

test('CaptionsLayer_WhenLookCaptionsOff_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(false), feedOf(live)));

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('CaptionsLayer_WhenCaptionsNotLive_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(
    mount,
    page,
    screen(deckWith(true), feedOf({ ...live, state: 'paused', pausedBy: 'leftApp' })),
  );

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('CaptionsLayer_WhenNoProvider_ShouldRenderNothing', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true), null));

  await expect(page.getByTestId(IDS.screenBar)).toHaveCount(0);
});

test('screenshot: big screen with captions and the join bar', async ({ mount, page }) => {
  await mountPlayer(mount, page, screen(deckWith(true, true), feedOf(live)));
  await expect(page.getByTestId(IDS.screenBar)).toBeVisible();
  await expect(page.getByTestId('join-bar').first()).toBeVisible();

  await expect(page.getByTestId('player-canvas')).toHaveScreenshot('captions-and-join-bar.png', {
    maxDiffPixels: 4000,
  });
});
