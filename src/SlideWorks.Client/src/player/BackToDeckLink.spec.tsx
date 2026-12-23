import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import type { DeckPlayView } from '../api/types';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay, sampleDeck } from '../test-support/fixtures/screens';
import { mountPlayer } from '../test-support/mountPlayer';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { Player } from './Player';

const owned: DeckPlayView = { ...sampleDeck, isOwner: true, sharedWithMe: false };
const shared: DeckPlayView = { ...sampleDeck, isOwner: false, sharedWithMe: true };
const linkOnly: DeckPlayView = { ...sampleDeck, isOwner: false, sharedWithMe: false };

const back = (page: Page) => page.getByTestId('player-back');

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
  await page.evaluate(() => window.history.replaceState(null, '', '#1'));
});

test('BackToDeckLink_WhenTheViewerCanEdit_ShouldLinkToTheDeckAtTheCurrentSlide', async ({
  mount,
  page,
}) => {
  await mountPlayer(mount, page, <Player deck={owned} />);

  await expect(back(page)).toHaveText(/Back to deck/);
  await expect(back(page)).toHaveAccessibleName('Back to deck');
  await expect(back(page)).toHaveAttribute('href', `/decks/${owned.id}#1`);
  await expect(back(page)).not.toHaveAttribute('target');

  await page.keyboard.press('End');
  await expect(back(page)).toHaveAttribute('href', `/decks/${owned.id}#${owned.slides.length}`);
});

test('BackToDeckLink_WhenTheDeckIsSharedWithTheViewer_ShouldLinkToTheirDecks', async ({
  mount,
  page,
}) => {
  await mountPlayer(mount, page, <Player deck={shared} />);

  await expect(back(page)).toHaveAccessibleName('Back to decks');
  await expect(back(page)).toHaveAttribute('href', '/decks');
});

test('BackToDeckLink_WhenTheViewerHasOnlyTheLink_ShouldNotShow', async ({ mount, page }) => {
  await mountPlayer(mount, page, <Player deck={linkOnly} />);

  await expect(page.getByTestId('player-controls')).toBeVisible();
  await expect(back(page)).toHaveCount(0);
});

test('BackToDeckLink_WhenTabbing_ShouldBeFirst', async ({ mount, page }) => {
  await mountPlayer(mount, page, <Player deck={owned} />);
  await expect(back(page)).toBeVisible();

  await page.keyboard.press('Tab');

  await expect(back(page)).toBeFocused();
});

test('BackToDeckLink_WhenFullscreen_ShouldHideAndComeBackAfter', async ({ mount, page }) => {
  await mountPlayer(mount, page, <Player deck={owned} />);
  await expect(back(page)).toBeVisible();

  await page.getByTestId('player-fullscreen').click();
  await expect(page.getByTestId('player-fullscreen')).toHaveAccessibleName('Exit fullscreen');
  await expect(back(page)).toHaveCount(0);

  await page.getByTestId('player-fullscreen').click();
  await expect(back(page)).toBeVisible();
});

test('BackToDeckLink_WhenOnAPhone_ShouldShortenButKeepItsName', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mountPlayer(mount, page, <Player deck={owned} />);

  await expect(back(page).getByText('Deck', { exact: true })).toBeVisible();
  await expect(back(page).getByText('Back to deck', { exact: true })).toBeHidden();
  await expect(back(page)).toHaveAccessibleName('Back to deck');
});

// The control bar shows in an audience window only while nothing else drives it, and even then has no way back.
test('BackToDeckLink_WhenInTheAudienceWindow_ShouldNotShow', async ({ mount, page }) => {
  await stubApi(page, {
    [`/api/play/${deckPlay.id}`]: {
      json: { ...deckPlay, isOwner: true } satisfies DeckPlayView,
    },
  });
  const state = presentationState({
    deckId: deckPlay.id,
    slide: 1,
    step: 0,
    connected: [{ clientId: 'k-2', role: 'audience', label: 'Room' }],
  });
  await stubDeckHub(page, { presentation: { state: { ...state, seq: undefined } } });
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/d/${deckPlay.id}/${deckPlay.slug}?present` },
  });

  await expect(page.getByTestId('audience-mode')).toHaveAttribute('data-following', 'true');
  await expect(page.getByTestId('player-controls')).toBeVisible();
  await expect(back(page)).toHaveCount(0);
});

for (const [size, viewport] of [
  ['desktop', { width: 1280, height: 720 }],
  ['phone', { width: 390, height: 700 }],
] as const) {
  test(`screenshot: player bar with Back to deck at ${size} width`, async ({ mount, page }) => {
    await page.setViewportSize(viewport);
    await mountPlayer(mount, page, <Player deck={owned} />);
    await expect(back(page)).toBeVisible();

    await expect(page.getByTestId('player-controls')).toHaveScreenshot(`player-back-${size}.png`);
  });
}
