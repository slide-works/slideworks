import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlayView } from '../api/types';
import type { LiveView } from '../live/liveView';
import type { PresentationState } from '../presentation/types';
import { JoinProvider } from '../slides/JoinContext';
import { COUNTDOWN_KEY, runningWith, slideTimer } from '../test-support/fixtures/countdown';
import { guestView } from '../test-support/fixtures/guestStates';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
import { settle } from '../test-support/gate';
import { stubDeckHub, type StubPresentationState } from '../test-support/stubDeckHub';
import { AudienceFollower } from './AudienceFollower';
import { Player } from './Player';

// The big screen's countdown (SW-614 C6, C7): the key C, and the owner's player counting by itself while the deck isn't
// live and it follows nothing. The page's clock is held still and moved by hand.

const timers = {
  2: slideTimer(),
  4: { ...slideTimer(), key: 'k4', label: 'Break', limitMs: 300_000, start: 'manual' as const },
  5: { ...slideTimer(), key: 'k5', label: 'Lab 2', limitMs: 600_000 },
};
// Six slides of the sample's practice layout: 2, 4 and 5 have a timer.
const deck: DeckPlayView = {
  ...deckPlay,
  slides: Array.from({ length: 6 }, (_, i) => {
    const timer = timers[(i + 1) as keyof typeof timers];
    return { ...deckPlay.slides[1], number: i + 1, ...(timer && { timer }) };
  }),
};

const ring = (page: Page, slide: number) =>
  page.getByTestId(`player-slide-${slide}`).getByTestId('slide-countdown');
const time = (page: Page, slide: number) =>
  page.getByTestId(`player-slide-${slide}`).getByTestId('slide-countdown-time');

async function holdClock(page: Page, hash = '#2') {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.evaluate((h) => (window.location.hash = h), hash);
}

async function expectRing(page: Page, slide: number, phase: string, shown: string) {
  await expect(ring(page, slide)).toHaveAttribute('data-phase', phase);
  await expect(time(page, slide)).toHaveText(shown);
}

// Goes to a slide by its number, as a presenter would.
async function goTo(page: Page, slide: number) {
  await page.keyboard.press(String(slide));
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(`player-slide-${slide}`)).toBeVisible();
}

const helpRow = (page: Page) =>
  page.getByTestId('keys-help-row').filter({ hasText: 'Start or pause the countdown' });

test('Player_WhenOpenedOnATimerSlide_ShouldCountByItselfAndSendNothing', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  const hub = await stubDeckHub(page, { presentation: { state: presentationState() } });

  await mount(<Player deck={deck} />);
  await expectRing(page, 2, 'running', '25:00');
  await page.clock.runFor(60_000);

  await expectRing(page, 2, 'running', '24:00');
  expect(hub.presentationJoins).toEqual([]);
  expect(hub.countdowns).toEqual([]);
});

test('Player_WhenCIsPressedAlone_ShouldPauseAndResume', async ({ mount, page }) => {
  await holdClock(page);
  await mount(<Player deck={deck} />);
  await page.clock.runFor(60_000);

  await page.keyboard.press('c');
  await expectRing(page, 2, 'paused', '24:00');
  await page.clock.runFor(60_000);
  await expectRing(page, 2, 'paused', '24:00');
  await page.keyboard.press('C');
  await expectRing(page, 2, 'running', '24:00');
  await page.clock.runFor(60_000);

  await expectRing(page, 2, 'running', '23:00');
});

test('Player_WhenTheTimerIsManual_ShouldWaitForC', async ({ mount, page }) => {
  await holdClock(page, '#4');
  await mount(<Player deck={deck} />);
  await page.clock.runFor(60_000);
  await expectRing(page, 4, 'ready', '5:00');

  await page.keyboard.press('c');
  await page.clock.runFor(60_000);

  await expectRing(page, 4, 'running', '4:00');
});

test('Player_WhenASlideIsComeBackTo_ShouldNotStartItsCountdownAgain', async ({ mount, page }) => {
  await holdClock(page);
  await mount(<Player deck={deck} />);
  await page.clock.runFor(60_000);
  await goTo(page, 3);
  await page.clock.runFor(60_000);
  await goTo(page, 2);
  // It went on while another slide showed.
  await expectRing(page, 2, 'running', '23:00');

  await page.clock.fastForward(23 * 60_000);
  await expect(ring(page, 2)).toHaveAttribute('data-phase', 'up');
  await page.keyboard.press('c');
  await expect(ring(page, 2)).toHaveAttribute('data-phase', 'up');
  await goTo(page, 3);
  await goTo(page, 2);
  await page.clock.runFor(60_000);

  await expectRing(page, 2, 'ready', '25:00');
});

test('Player_WhenASecondTimerSlideShows_ShouldWaitAndCShouldPauseTheFirst', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  await mount(<Player deck={deck} />);
  await page.clock.runFor(60_000);
  await goTo(page, 5);
  await page.clock.runFor(60_000);
  await expectRing(page, 5, 'still', '10:00');

  await page.keyboard.press('c');
  await goTo(page, 2);

  await expectRing(page, 2, 'paused', '23:00');
});

test('Player_WhenTheViewerDoesNotOwnTheDeck_ShouldStandStillAndIgnoreC', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  await mount(<Player deck={{ ...deck, isOwner: false }} />);
  await page.clock.runFor(60_000);
  await page.keyboard.press('c');
  await page.clock.runFor(60_000);

  await expectRing(page, 2, 'still', '25:00');
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(helpRow(page)).toHaveCount(0);
});

test('Player_WhenTheDeckHasATimer_ShouldListCInTheKeysHelp', async ({ mount, page }) => {
  await mount(<Player deck={deck} />);

  await page.keyboard.press('?');

  await expect(helpRow(page)).toHaveText('CStart or pause the countdown');
});

test('Player_WhenTheDeckHasNoTimer_ShouldNotListC', async ({ mount, page }) => {
  await mount(<Player deck={deckPlay} />);

  await page.keyboard.press('?');

  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(helpRow(page)).toHaveCount(0);
});

test('Player_WhenCIsHeldModifiedTypedOrOverADialog_ShouldActAtMostOnce', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  await mount(<Player deck={deck} />);
  await expectRing(page, 2, 'running', '25:00');

  await page.keyboard.press('Control+c');
  await page.keyboard.press('Meta+c');
  await page.keyboard.press('Alt+c');
  await page.evaluate(() => {
    const field = document.createElement('input');
    field.id = 'typing';
    document.body.append(field);
    field.focus();
  });
  await page.keyboard.press('c');
  await page.evaluate(() => document.getElementById('typing')!.remove());
  await page.keyboard.press('?');
  await page.keyboard.press('c');
  await page.keyboard.press('Escape');
  await expectRing(page, 2, 'running', '25:00');

  await page.keyboard.down('c');
  await page.keyboard.down('c');
  await page.keyboard.up('c');
  await expectRing(page, 2, 'paused', '25:00');

  // As F and B do, C drops a half-typed slide number and does its own job.
  await page.keyboard.press('5');
  await expect(page.getByTestId('typed-slide')).toBeVisible();
  await page.keyboard.press('c');
  await expect(page.getByTestId('typed-slide')).toHaveCount(0);
  await expectRing(page, 2, 'running', '25:00');
});

test('Player_WhenADeckReReadChangesOrRemovesTheTimer_ShouldKeepTheRunningCountdown', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  const player = await mount(<Player deck={deck} />);
  await page.clock.runFor(60_000);
  const withSecond = (timer?: ReturnType<typeof slideTimer>): DeckPlayView => ({
    ...deck,
    slides: deck.slides.map((slide) => (slide.number === 2 ? { ...slide, timer } : slide)),
  });

  await player.update(<Player deck={withSecond({ ...slideTimer(), limitMs: 120_000 })} />);
  await expectRing(page, 2, 'running', '24:00');
  await player.update(<Player deck={withSecond(undefined)} />);

  await expect(ring(page, 2)).toHaveCount(0);
});

test('Player_WhenAnEditGivesTheSlideOnScreenATimer_ShouldStandAtItsFullTime', async ({
  mount,
  page,
}) => {
  await holdClock(page, '#3');
  const player = await mount(<Player deck={deck} />);
  const edited: DeckPlayView = {
    ...deck,
    slides: deck.slides.map((slide) =>
      slide.number === 3 ? { ...slide, timer: { ...slideTimer(), key: 'k3' } } : slide,
    ),
  };

  await player.update(<Player deck={edited} />);
  await page.clock.runFor(5_000);

  await expectRing(page, 3, 'still', '25:00');
});

const join = { ...deckPlay.join, live: true };
const notLive = { ...deckPlay.join, live: false };
const liveView = (live: boolean): LiveView => ({
  sessionId: live ? 'session-1' : null,
  code: join.code,
  codeLabel: join.codeLabel,
  joinUrl: join.joinUrl,
  hostLabel: join.hostLabel,
  live,
  joinedCount: 0,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
});

// The room's presentation with slide 2's countdown ten minutes in.
const roomState = (over: Partial<PresentationState> = {}): StubPresentationState => {
  const state = presentationState({
    deckId: deck.id,
    slide: 2,
    step: 0,
    connected: [{ clientId: 'k-1', role: 'presenter', label: 'Laptop' }],
    countdown: runningWith(900_000),
    ...over,
  });
  return { ...state, seq: undefined };
};

async function stubLive(page: Page, live: boolean, options: { holdJoin?: boolean } = {}) {
  let open = live;
  await page.route(`**/api/decks/${deck.id}/live`, (route) => {
    if (route.request().method() === 'POST') open = true;
    if (route.request().method() === 'DELETE') {
      open = false;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ json: liveView(open) });
  });
  return stubDeckHub(page, {
    presentation: { state: roomState(), ...options },
    audience: { state: guestView('live').state },
  });
}

const owned = (live: boolean) => (
  <JoinProvider deckId={deck.id} join={live ? join : notLive} owner>
    <Player deck={deck} />
  </JoinProvider>
);

test('Player_WhenTheDeckGoesLiveAndEnds_ShouldHandOverAndThenWaitForC', async ({ mount, page }) => {
  await holdClock(page);
  const hub = await stubLive(page, false, { holdJoin: true });
  await mount(owned(false));
  await page.clock.runFor(10_000);
  await expectRing(page, 2, 'running', '24:50');

  await page.getByTestId('live-chip-go-live').click();
  // Joining: the player's own countdown has stopped and nothing runs until the room's state is here.
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  // Short of the 30 seconds after which the hub client gives up on a silent server.
  await page.clock.runFor(5_000);
  await expectRing(page, 2, 'still', '25:00');
  hub.releasePresentationJoins();
  await expectRing(page, 2, 'running', '15:00');

  await page.getByTestId('live-chip-end').click();
  await expectRing(page, 2, 'ready', '25:00');
  await page.clock.runFor(60_000);
  await expectRing(page, 2, 'ready', '25:00');
  // Nothing is used any more, so another timer slide starts as it shows.
  await goTo(page, 5);
  await expectRing(page, 5, 'running', '10:00');
  expect(hub.countdowns).toEqual([]);
});

test('Player_WhenTheDeckIsAlreadyLive_ShouldSendWhatCMeansToTheRoom', async ({ mount, page }) => {
  await holdClock(page);
  const hub = await stubLive(page, true, { holdJoin: true });
  await mount(owned(true));
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  // Short of the 30 seconds after which the hub client gives up on a silent server.
  await page.clock.runFor(5_000);
  await expectRing(page, 2, 'still', '25:00');
  await page.keyboard.press('c');

  hub.releasePresentationJoins();
  await expectRing(page, 2, 'running', '15:00');
  await page.keyboard.press('c');

  await expect.poll(() => hub.countdowns).toEqual([{ command: 'pause', key: COUNTDOWN_KEY }]);
});

test('Player_WhenTheLiveConnectionIsDown_ShouldNotOfferC', async ({ mount, page }) => {
  const hub = await stubLive(page, true, { holdJoin: true });
  await mount(owned(true));
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await expect(ring(page, 2)).toHaveAttribute('data-phase', 'running');

  hub.drop();
  await expect(page.getByTestId('player-reconnecting')).toBeVisible();
  await page.keyboard.press('c');
  await page.keyboard.press('?');

  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(helpRow(page)).toHaveCount(0);
  await settle(page, 300);
  expect(hub.countdowns).toEqual([]);
});

test('AudienceFollower_WhenFollowing_ShouldNotCountAloneAndCShouldAskTheRoom', async ({
  mount,
  page,
}) => {
  await holdClock(page);
  const hub = await stubDeckHub(page, {
    presentation: {
      state: roomState({
        countdown: { ...runningWith(900_000), state: 'paused', leftMs: 900_000, clock: undefined },
      }),
      holdJoin: true,
    },
  });
  await mount(<AudienceFollower deck={deck} />);
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  // Short of the 30 seconds after which the hub client gives up on a silent server.
  await page.clock.runFor(5_000);
  await expectRing(page, 2, 'still', '25:00');

  hub.releasePresentationJoins();
  await expectRing(page, 2, 'paused', '15:00');
  await page.keyboard.press('c');

  await expect.poll(() => hub.countdowns).toEqual([{ command: 'start', key: COUNTDOWN_KEY }]);
});

test('AudienceFollower_WhenRefused_ShouldCountByItself', async ({ mount, page }) => {
  await holdClock(page);
  await stubDeckHub(page, { presentation: { state: roomState(), refuse: true } });

  await mount(<AudienceFollower deck={deck} />);
  await expect(page.getByTestId('audience-mode')).toHaveCount(0);

  await expectRing(page, 2, 'running', '25:00');
});
