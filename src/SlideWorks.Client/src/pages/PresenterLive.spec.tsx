import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PresenterView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import type { LiveView } from '../live/liveView';
import type { PresentationState } from '../presentation/types';
import { guestView, readingIn as readingInEvent } from '../test-support/fixtures/guestStates';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

const base = presenterView();
const deckId = base.id;
const route = { hooksConfig: { route: `/decks/${deckId}/present` } };
const liveUrl = `**/api/decks/${deckId}/live`;
const JOIN_SLIDE = 9;
// The narrowest the presenter window's top bar is held to one row at: the live chip, the timer and a phone and an
// audience window connected (the repo states no minimum, so this is the width the bar was measured to fit at).
const MIN_WIDTH = 1200;

const idle: LiveView = {
  sessionId: null,
  code: base.join.code,
  codeLabel: base.join.codeLabel,
  joinUrl: base.join.joinUrl,
  hostLabel: base.join.hostLabel,
  live: false,
  joinedCount: 0,
  joinBar: false,
  readingIn: null,
};
const open: LiveView = { ...idle, sessionId: 'session-1', live: true, joinedCount: 7 };

// The talk paused, so nothing on screen ticks.
const paused = (overrides: Partial<PresentationState> = {}) =>
  presentationState({ timer: { state: 'paused', elapsedMs: 760000 }, ...overrides });

// The deck with slide 9 as its join slide, live or not as the deck's join says.
function withJoinSlide(live: boolean): PresenterView {
  const view = presenterView();
  view.slides[JOIN_SLIDE - 1] = { ...view.slides[JOIN_SLIDE - 1], layout: 'join', slots: {} };
  view.join = { ...view.join, live };
  return view;
}

type Server = { view: PresenterView; session: LiveView; calls: string[] };

// Plays the presenter view and /live at the network boundary. The session is the server's: Go live and End change it,
// and a later read of the presenter view carries its live state, as the real server's does.
async function stubServer(page: Page, session: LiveView, joinSlide = false): Promise<Server> {
  const server: Server = {
    view: joinSlide ? withJoinSlide(session.live) : presenterView(),
    session,
    calls: [],
  };
  server.view.join = { ...server.view.join, live: session.live };
  await page.route(`**/api/decks/${deckId}/presenter`, (request) => {
    server.view = { ...server.view, join: { ...server.view.join, live: server.session.live } };
    return request.fulfill({ json: server.view });
  });
  await page.route(liveUrl, (request) => {
    const method = request.request().method();
    server.calls.push(method);
    if (method === 'POST') server.session = { ...open, joinedCount: 0 };
    if (method === 'DELETE') {
      server.session = { ...idle };
      return request.fulfill({ status: 204 });
    }
    return request.fulfill({ json: server.session });
  });
  await stubApi(page, { '/api/me': { json: me } });
  return server;
}

async function openPresenter(
  page: Page,
  mount: (component: React.JSX.Element, options: typeof route) => Promise<unknown>,
  session: LiveView,
  { joinSlide = false, state = paused() }: { joinSlide?: boolean; state?: PresentationState } = {},
) {
  const hub = await stubDeckHub(page, {
    presentation: { state },
    audience: { state: guestView('live').state },
  });
  const server = await stubServer(page, session, joinSlide);
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId('presenter-now')).toBeVisible();
  return { hub, server };
}

const chip = (page: Page) => page.getByTestId('presenter-live-chip');

test.beforeEach(async ({ page }) => {
  await page.route(`**${base.look.logo!.url}`, (request) =>
    request.fulfill({
      path: 'src/test-support/fixtures/sample-image.png',
      contentType: 'image/png',
    }),
  );
});

test('PresenterPage_WhenOwnerNotLive_ShouldOfferGoLiveInTheTopBar', async ({ mount, page }) => {
  await openPresenter(page, mount, idle);

  await expect(chip(page).getByRole('button', { name: `Go live for ${base.title}` })).toBeVisible();
  await expect(page.getByTestId('live-chip-end')).toHaveCount(0);
});

test('PresenterPage_WhenGoLiveClickedAndEndClicked_ShouldShowThePillThenGoLiveAgain', async ({
  mount,
  page,
}) => {
  const { server } = await openPresenter(page, mount, idle);

  await page.getByRole('button', { name: `Go live for ${base.title}` }).click();
  await expect(page.getByTestId('live-chip-code')).toHaveText(base.join.codeLabel);
  await expect(page.getByTestId('live-chip-count')).toHaveText('0 joined');
  await expect(page.getByTestId('live-chip-join-bar')).toBeVisible();
  await page.getByRole('button', { name: `End live session for ${base.title}` }).click();

  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
  await expect(page.getByTestId('live-chip-end')).toHaveCount(0);
  expect(server.calls).toEqual(['GET', 'POST', 'DELETE']);
});

test('PresenterPage_WhenDeckIsLive_ShouldShowThePillWithTheCodeAndTheJoinedCount', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount, open);

  await expect(page.getByTestId('live-chip-code')).toHaveText(base.join.codeLabel);
  await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
  await expect(page.getByTestId('live-chip-join-bar')).toHaveAttribute('aria-pressed', 'false');
});

test('PresenterPage_WhenGoLiveFails_ShouldShowAMessage', async ({ mount, page }) => {
  await openPresenter(page, mount, idle);
  await page.route(liveUrl, (request) =>
    request.request().method() === 'POST'
      ? request.fulfill({ status: 500, json: { error: 'boom' } })
      : request.fallback(),
  );

  await page.getByTestId('live-chip-go-live').click();

  await expect(page.getByTestId('live-chip-error')).toHaveText('Could not go live.');
  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
});

test('PresenterPage_WhenAnotherWindowEndsTheSession_ShouldShowGoLiveAgain', async ({
  mount,
  page,
}) => {
  const { hub, server } = await openPresenter(page, mount, open);
  await expect(page.getByTestId('live-chip-end')).toBeVisible();

  server.session = { ...idle };
  hub.push({ type: 'liveChanged', deckId });

  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
});

test('PresenterPage_WhenAnotherWindowGoesLive_ShouldShowThePill', async ({ mount, page }) => {
  const { hub, server } = await openPresenter(page, mount, idle);
  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();

  server.session = { ...open };
  hub.push({ type: 'liveChanged', deckId });

  await expect(page.getByTestId('live-chip-code')).toHaveText(base.join.codeLabel);
  await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
});

test('PresenterPage_WhenCurrentSlideIsAJoinSlideAndLive_ShouldShowTheCodeAndTheCount', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount, open, {
    joinSlide: true,
    state: paused({ slide: JOIN_SLIDE }),
  });

  const now = page.getByTestId('presenter-now');
  await expect(now.getByTestId('join-code')).toHaveText(base.join.codeLabel);
  await expect(now.getByTestId('join-qr')).toBeVisible();
  await expect(now.getByTestId('join-count')).toContainText('7 joined');
  await expect(now.getByTestId('join-not-live')).toHaveCount(0);
});

test('PresenterPage_WhenCurrentSlideIsAJoinSlideAndNotLive_ShouldSayNotLiveYet', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount, idle, { joinSlide: true, state: paused({ slide: JOIN_SLIDE }) });

  await expect(page.getByTestId('presenter-now').getByTestId('join-not-live')).toContainText(
    'Not live yet',
  );
});

test('PresenterPage_WhenTheNextSlideIsAJoinSlideAndLive_ShouldShowItLiveInThePreview', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount, open, {
    joinSlide: true,
    state: paused({ slide: JOIN_SLIDE - 1 }),
  });

  const next = page.getByTestId('presenter-next');
  await expect(next.getByTestId('join-code')).toHaveText(base.join.codeLabel);
  await expect(next.getByTestId('join-not-live')).toHaveCount(0);
});

test('PresenterPage_WhenOverviewOpenAndLive_ShouldShowTheJoinSlideLive', async ({
  mount,
  page,
}) => {
  await openPresenter(page, mount, open, { joinSlide: true });

  await page.keyboard.press('o');

  const thumb = page.getByTestId(`overview-slide-${JOIN_SLIDE}`);
  await expect(thumb.getByTestId('join-code')).toHaveText(base.join.codeLabel);
  await expect(thumb.getByTestId('join-not-live')).toHaveCount(0);
});

test('PresenterPage_WhenJoinBarToggled_ShouldSendNoMove', async ({ mount, page }) => {
  const { hub } = await openPresenter(page, mount, open, { state: paused({ slide: 12 }) });

  // A chip control is not a move: the window's position and the presentation stay as they were.
  await page.getByTestId('live-chip-join-bar').click();
  await expect(page.getByTestId('presenter-count')).toHaveText('12 / 16');
  expect(hub.updates).toEqual([]);
});

test('PresenterTopBar with the live chip not live screenshot', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPresenter(page, mount, idle);
  await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
  await expect(page.getByTestId('live-chip-error')).toHaveCount(0);
  await expect(page.getByTestId('presenter-top-bar')).toHaveScreenshot();
});

test('PresenterTopBar with the live chip live screenshot', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openPresenter(page, mount, open);
  await expect(page.getByTestId('live-chip-count')).toHaveText('7 joined');
  await expect(page.getByTestId('live-chip-error')).toHaveCount(0);
  await expect(page.getByTestId('presenter-top-bar')).toHaveScreenshot();
});

// A top bar is one row when the title, the live chip and the timer sit side by side: a second row doubles its height.
const barHeight = (page: Page) =>
  page.getByTestId('presenter-top-bar').evaluate((bar) => bar.getBoundingClientRect().height);
const ONE_ROW_MAX_PX = 64;

for (const session of [
  { name: 'not live', view: idle, ready: 'live-chip-go-live' },
  { name: 'live', view: open, ready: 'live-chip-end' },
]) {
  test(`PresenterTopBar_WhenWindowIsAtItsMinimumWidthAndOwner${session.name === 'live' ? 'Live' : 'NotLive'}_ShouldFitOneRow`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: MIN_WIDTH, height: 800 });
    await openPresenter(page, mount, session.view);
    await expect(page.getByTestId(session.ready)).toBeVisible();
    await expect(page.getByTestId('live-chip-error')).toHaveCount(0);

    expect(await barHeight(page)).toBeLessThan(ONE_ROW_MAX_PX);
  });
}

// Reading in (SW-886 K11, D17) with four languages, live: the fixture's English 31, Thai 9, Japanese 5 and Spanish 2.
const reading: LiveView = { ...open, readingIn: readingInEvent().counts };
const READING_IN_NAME = 'Reading in: English 31, Thai 9, Japanese 5, Spanish 2';
const WIDE = 1600;
const readingInGroup = (page: Page) => page.getByTestId('reading-in');
const drawnCounts = (page: Page) => page.getByTestId('reading-in-count').filter({ visible: true });
const drawnMore = (page: Page) => page.getByTestId('reading-in-more').filter({ visible: true });

test('PresenterTopBar_WhenWindowIsAtItsMinimumWidthAndReadingInIsShown_ShouldFitOneRow', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: MIN_WIDTH, height: 800 });
  await openPresenter(page, mount, reading);
  await expect(page.getByTestId('live-chip-end')).toBeVisible();
  await expect(readingInGroup(page)).toBeVisible();

  await expect(drawnCounts(page)).toHaveText(['EN 31', 'ไทย 9']);
  await expect(drawnMore(page)).toHaveText(['+2']);
  await expect(readingInGroup(page).getByText('Reading in', { exact: true })).toBeHidden();
  await expect(readingInGroup(page)).toHaveAttribute('aria-label', READING_IN_NAME);
  expect(await barHeight(page)).toBeLessThan(ONE_ROW_MAX_PX);
});

test('PresenterTopBar_WhenWindowIsAtItsMinimumWidthAndReadingInIsShown_ShouldKeepTheDeviceChipsNames', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: MIN_WIDTH, height: 800 });
  await openPresenter(page, mount, reading);
  await expect(readingInGroup(page)).toBeVisible();

  const chips = page.getByTestId('presenter-chip');
  await expect(chips).toHaveCount(2);
  // The text is drawn for screen readers only: the chip is no wider than its dot and padding.
  expect(await chips.first().evaluate((chip) => chip.getBoundingClientRect().width)).toBeLessThan(
    40,
  );
  await expect(chips.first()).toMatchAriaSnapshot('- text: Audience Chrome on Windows');
  await expect(chips.nth(1)).toMatchAriaSnapshot('- text: Phone Safari on iPhone');
});

test('PresenterTopBar_WhenWindowIsWideAndReadingInIsShown_ShouldDrawTheLabelAndFourEntries', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: WIDE, height: 800 });
  await openPresenter(page, mount, reading);
  await expect(readingInGroup(page)).toBeVisible();

  await expect(readingInGroup(page).getByText('Reading in', { exact: true })).toBeVisible();
  await expect(drawnCounts(page)).toHaveText(['EN 31', 'ไทย 9', '日本語 5', 'ES 2']);
  await expect(drawnMore(page)).toHaveCount(0);
  await expect(page.getByTestId('presenter-chip').first()).toHaveText('Audience Chrome on Windows');
  await expect(page.getByTestId('presenter-chip').first().getByText('Audience')).toBeVisible();
  await expect(readingInGroup(page)).toHaveAttribute('aria-label', READING_IN_NAME);
  expect(await barHeight(page)).toBeLessThan(ONE_ROW_MAX_PX);
});

// Two shots: the compact Reading in with the device chips' dots at the minimum width, and the full form when wide.
test('screenshot: presenter top bar with reading in', async ({ mount, page }) => {
  await page.setViewportSize({ width: MIN_WIDTH, height: 800 });
  await openPresenter(page, mount, reading);
  await expect(drawnCounts(page)).toHaveCount(2);
  await expect(page.getByTestId('presenter-top-bar')).toHaveScreenshot();

  await page.setViewportSize({ width: WIDE, height: 800 });
  await expect(drawnCounts(page)).toHaveCount(4);
  await expect(page.getByTestId('presenter-top-bar')).toHaveScreenshot();
});
