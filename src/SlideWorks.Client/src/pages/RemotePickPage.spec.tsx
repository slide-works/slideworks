import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { LocationProbe } from '../test-support/LocationProbe';
import { livePresentations, presenterView } from '../test-support/fixtures/presenting';
import { NavigationTypeProbe } from '../test-support/NavigationTypeProbe';
import { deckCover, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

const LIST = '/api/presentations';
const DECK = livePresentations().presentations[0].deckId;

test('remote pick page shows a card per live presentation', async ({ mount, page }) => {
  const view = livePresentations();
  view.presentations.push({
    deckId: 'Zz9otherDeck1',
    title: 'Second talk',
    slide: 2,
    total: 5,
    startedLabel: 'started 1 min ago',
    inControl: null,
    windows: [
      { role: 'presenter', label: 'Firefox on Linux' },
      { role: 'audience', label: 'Chrome on Windows' },
    ],
  });
  await stubApi(page, { '/api/me': { json: me }, [LIST]: { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-signed-in')).toHaveText(`Signed in as ${me.name}`);
  const cards = page.getByTestId('remote-live-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByTestId('remote-live-title')).toHaveText('Ship smaller');
  await expect(cards.first().getByTestId('remote-live-slide')).toHaveText(
    'Slide 8 of 16 · started 12 min ago',
  );
  await expect(cards.first().getByTestId('remote-live-window')).toHaveText(
    'Chrome on Windows · presenter view',
  );
  await expect(cards.nth(1).getByTestId('remote-live-window')).toHaveCount(2);
  await expect(page.getByTestId('remote-empty')).toHaveCount(0);
  await expect(page.getByTestId('app-shell')).toHaveCount(0);
});

test('screenshot: remote pick page on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const view = livePresentations();
  view.presentations.push({
    ...view.presentations[0],
    deckId: 'Zz9otherDeck1',
    title: 'Platform reliability and capacity: the plan for the next four quarters',
    slide: 2,
    total: 5,
    startedLabel: 'started 1 min ago',
    inControl: null,
  });
  await stubApi(page, {
    '/api/me': { json: { ...me, avatar: { ...me.avatar, pictureUrl: null } } },
    [LIST]: { json: view },
    '/api/decks/*/cover*': { json: deckCover },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.locator('[data-testid="deck-cover"][data-state="loaded"]')).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('remote-pick-phone.png', { fullPage: true });
});

test('remote pick page control link opens the talk in speaker mode', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [LIST]: { json: livePresentations() } });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: '/remote' } },
  );

  await page.getByRole('link', { name: 'Control this talk: Ship smaller' }).click();
  await expect(page.getByTestId('location')).toHaveText(`/remote/${DECK}`);
});

test('remote pick page shows the empty state when nothing is live', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [LIST]: { json: { presentations: [] } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-empty')).toBeVisible();
  await expect(page.getByTestId('remote-live-card')).toHaveCount(0);
});

test('remote pick page shows a message when the list fails to load', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { status: 500, json: { error: 'boom' } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-error')).toBeVisible();
  await expect(page.getByTestId('remote-empty')).toHaveCount(0);
});

test('remote pick page keeps the last list on a failed re-read and Try again recovers', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: me } });
  let reads = 0;
  await page.route(`**${LIST}`, (route) => {
    reads++;
    return reads === 2
      ? route.fulfill({ status: 500, json: { error: 'boom' } })
      : route.fulfill({ json: livePresentations() });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-live-card')).toHaveCount(1);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('remote-error')).toBeVisible();
  await expect(page.getByTestId('remote-live-card')).toHaveCount(1);

  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('remote-error')).toHaveCount(0);
  await expect(page.getByTestId('remote-live-card')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Presenting now' })).toBeFocused();
  expect(reads).toBe(3);
});

test('remote pick page forwards a live deck param to speaker mode with replace', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: me }, [LIST]: { json: livePresentations() } });
  await mount(
    <LocationProbe>
      <NavigationTypeProbe />
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: `/remote?deck=${DECK}` } },
  );

  await expect(page.getByTestId('location')).toHaveText(`/remote/${DECK}`);
  await expect(page.getByTestId('navigation-type')).toHaveText('REPLACE');
});

test('remote pick page lists the talks with a note when the deck param is not live', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { json: livePresentations() },
    // Their own deck: the presenter view answers, so it is only not live.
    '/api/decks/NotLiveDeck1/presenter': { json: presenterView() },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote?deck=NotLiveDeck1' } });

  await expect(page.getByTestId('remote-not-live')).toHaveText("That talk isn't live right now.");
  await expect(page.getByTestId('remote-live-card')).toHaveCount(1);
  await expect(page.getByTestId('speaker-page')).toHaveCount(0);
});

test('remote pick page reads the list again when the page becomes visible', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: me } });
  let reads = 0;
  await page.route(`**${LIST}`, (route) => {
    reads++;
    return route.fulfill({ json: reads === 1 ? { presentations: [] } : livePresentations() });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-empty')).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('remote-live-card')).toHaveCount(1);
  await expect(page.getByTestId('remote-empty')).toHaveCount(0);
  expect(reads).toBe(2);
});

test('remote pick page row says who is presenting when a phone holds control', async ({
  mount,
  page,
}) => {
  const view = livePresentations();
  view.presentations[0].inControl = 'Sam Lee';
  view.presentations.push({ ...view.presentations[0], deckId: 'Zz9otherDeck1', inControl: null });
  await stubApi(page, { '/api/me': { json: me }, [LIST]: { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  const cards = page.getByTestId('remote-live-card');
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByTestId(CAPTIONS_TEST_IDS.pickInControl)).toHaveText(
    'Sam Lee is presenting',
  );
  await expect(cards.nth(1).getByTestId(CAPTIONS_TEST_IDS.pickInControl)).toHaveCount(0);
});

test('RemotePickPage_WhenTheNamedDeckIsSomeoneElses_ShouldSaySoAndLinkToIt', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { json: livePresentations() },
    '/api/decks/OtherDeck123/presenter': { status: 404, json: { error: 'Deck not found' } },
    '/api/play/OtherDeck123': { json: { id: 'OtherDeck123', slug: 'theirs' } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote?deck=OtherDeck123' } });

  await expect(page.getByTestId('remote-not-yours')).toHaveText("This presentation isn't yours.");
  await expect(page.getByTestId('remote-view-deck')).toHaveAttribute(
    'href',
    '/d/OtherDeck123/theirs',
  );
  await expect(page.getByTestId('remote-own-talks')).toHaveAttribute('href', '/remote');
  await expect(page.getByTestId('remote-not-live')).toHaveCount(0);
});

test('RemotePickPage_WhenATalkIsLive_ShouldShowItsPictureTheAvatarAndTheHint', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { json: livePresentations() },
    [`/api/decks/${DECK}/cover*`]: { json: deckCover },
  });
  const asked = page.waitForRequest((request) => request.url().includes('/cover'));
  await mount(<AppRoutes />, { hooksConfig: { route: '/remote' } });

  await expect(page.getByTestId('remote-avatar')).toBeVisible();
  const slide = livePresentations().presentations[0].slide;
  expect(new URL((await asked).url()).search).toBe(`?slide=${slide}`);
  const cover = page.getByTestId('remote-live-card').getByTestId('deck-cover');
  await expect(cover).toHaveAttribute('data-state', 'loaded');
  await expect(page.getByTestId('remote-more')).toContainText('Not presenting anything else.');
});
