import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlayView } from '../api/types';
import type { LiveView } from '../live/liveView';
import type { PresentationConnection, PresentationState } from '../presentation/types';
import { JoinProvider } from '../slides/JoinContext';
import { slideTimer } from '../test-support/fixtures/countdown';
import { guestView } from '../test-support/fixtures/guestStates';
import { SLOTS as QUIZ_SLOTS } from '../test-support/fixtures/layoutSlots/quiz';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
import { stubDeckHub, type StubPresentationState } from '../test-support/stubDeckHub';
import { Player } from './Player';
import { settle } from '../test-support/gate';

// The owner's plain player while the deck is live: one more presenter-role client of the presentation. It follows the
// state it finds, publishes only the moves made in it, and never overwrites a presentation another window drives.

// The sample deck's three slides repeated to six, so a few presses in a row stay inside the deck.
const deck = {
  ...deckPlay,
  slides: Array.from({ length: 6 }, (_, i) => ({ ...deckPlay.slides[i % 3], number: i + 1 })),
};
const join = { ...deckPlay.join, live: true };
const open: LiveView = {
  sessionId: 'session-1',
  code: join.code,
  codeLabel: join.codeLabel,
  joinUrl: join.joinUrl,
  hostLabel: join.hostLabel,
  live: true,
  joinedCount: 3,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
};
const window1: PresentationConnection = {
  clientId: 'k-1',
  role: 'presenter',
  label: 'Chrome on Linux',
};
const phone: PresentationConnection = { clientId: 'k-3', role: 'phone', label: 'Phone' };
const audience: PresentationConnection = { clientId: 'k-2', role: 'audience', label: 'Room' };

// The stub numbers each state, newer than the last.
const stateAt = (
  slide: number,
  overrides: Partial<PresentationState> = {},
): StubPresentationState => {
  const state = presentationState({
    deckId: deckPlay.id,
    slide,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    connected: [],
    ...overrides,
  });
  return { ...state, seq: undefined };
};

const count = (page: Page) => page.getByTestId('player-count');
// Lets the page run its pending work, so a call it should not make has had its chance.
async function mountLivePlayer(
  mount: (component: React.JSX.Element) => Promise<unknown>,
  page: Page,
  state: StubPresentationState,
  hash = '',
  options: {
    holdUpdates?: boolean;
    holdJoin?: boolean;
    quizLeftAt?: { slide: number; step: number };
  } = {},
  shown: DeckPlayView = deck,
) {
  await page.evaluate((h) => (window.location.hash = h), hash);
  await page.route(`**/api/decks/${deckPlay.id}/live`, (request) =>
    request.fulfill({ json: open }),
  );
  const hub = await stubDeckHub(page, {
    presentation: { state, ...options },
    audience: { state: guestView('live').state },
  });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <Player deck={shown} />
    </JoinProvider>,
  );
  await expect(page.getByTestId('live-chip-end')).toBeVisible();
  return hub;
}

test('LivePlayer_WhenAPresenterWindowIsDriving_ShouldAdoptItsPositionAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(
    mount,
    page,
    stateAt(3, { black: true, connected: [window1, audience] }),
    '#1',
  );

  await expect(count(page)).toContainText('3');
  await expect(page.getByTestId('slide-3')).toBeVisible();
  await settle(page, 400);
  expect(hub.presentationJoins[0]).toMatchObject({ role: 'presenter', label: 'Player' });
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenAPhoneIsDriving_ShouldAdoptItsPositionAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [phone] }), '#3');

  await expect(page.getByTestId('slide-2')).toBeVisible();
  await settle(page, 400);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenMovedWhileAWindowDrives_ShouldPublishTheMoveKeepingTheBlackScreen', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { black: true, connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();

  await page.keyboard.press('ArrowRight');

  await expect(page.getByTestId('slide-3')).toBeVisible();
  expect(hub.updates).toEqual([{ slide: 3, step: 0, black: true, skipDeepDives: false }]);
});

test('LivePlayer_WhenTheRoomIsBlack_ShouldCoverTheSlideUntilItComesBack', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { black: true, connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();

  await expect(page.getByTestId('blackout')).toBeVisible();

  hub.pushState(stateAt(2, { black: false, connected: [window1] }));
  await expect(page.getByTestId('blackout')).toHaveCount(0);
});

test('LivePlayer_WhenBIsPressed_ShouldPublishTheBlackScreenAtTheSamePosition', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();

  await page.keyboard.press('b');

  await expect
    .poll(() => hub.updates)
    .toEqual([{ slide: 2, step: 0, black: true, skipDeepDives: false }]);
});

const untouched = (overrides: Partial<PresentationState> = {}) =>
  stateAt(1, { timer: { state: 'notStarted', elapsedMs: 0 }, ...overrides });

test('LivePlayer_WhenNobodyIsConnectedAndTheTalkIsUntouched_ShouldStartItAtItsOwnPositionOnce', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(
    mount,
    page,
    untouched({ connected: [audience], skipDeepDives: true }),
    '#2',
  );

  await expect(page.getByTestId('slide-2')).toBeVisible();
  await expect
    .poll(() => hub.updates)
    .toEqual([{ slide: 2, step: 0, black: false, skipDeepDives: true }]);
  await settle(page, 400);
  expect(hub.updates).toHaveLength(1);
});

test('LivePlayer_WhenNobodyIsConnectedButTheTalkIsPausedMidway_ShouldAdoptItAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(3, { connected: [audience] }), '#1');

  await expect(page.getByTestId('slide-3')).toBeVisible();
  await settle(page, 400);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenNobodyIsConnectedButTheScreenIsBlack_ShouldAdoptItAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, untouched({ black: true }), '#2');

  await expect(page.getByTestId('slide-1')).toBeVisible();
  await settle(page, 400);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenAWindowIsConnectedToAnUntouchedTalk_ShouldAdoptItAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, untouched({ connected: [window1] }), '#2');

  await expect(page.getByTestId('slide-1')).toBeVisible();
  await settle(page, 400);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenKeysArePressedInsideOneRoundTrip_ShouldSendEachMoveFromTheLastTarget', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }), '', {
    holdUpdates: true,
  });
  await expect(page.getByTestId('slide-2')).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');

  await expect.poll(() => hub.updates.length).toBe(3);
  const targets = hub.updates.map((u) => `${u.slide}.${u.step}`);
  expect(new Set(targets).size).toBe(3);
  hub.releaseUpdates();
  const last = hub.updates[2];
  await expect(page.getByTestId(`slide-${last.slide}`)).toBeVisible();
  // The third target is where the talk is: slide 2 has moved on by three steps or slides.
  expect(last.slide * 100 + last.step).toBeGreaterThan(200);
});

test('LivePlayer_WhenAnotherClientMovesAfterAPress_ShouldMoveOnFromTheirPosition', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => hub.updates.length).toBe(1);
  const before = hub.updates[0];

  hub.pushState(stateAt(4, { connected: [window1] }));
  await expect(page.getByTestId('slide-4')).toBeVisible();
  await page.keyboard.press('ArrowRight');

  await expect.poll(() => hub.updates.length).toBe(2);
  expect(hub.updates[1].slide * 100 + hub.updates[1].step).toBeGreaterThan(400);
  expect(before.slide).toBeLessThan(4);
});

test('LivePlayer_WhenAKeyIsPressedWhileTheFirstPublishIsInFlight_ShouldPublishItAfterTheSeed', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, untouched({ connected: [audience] }), '#2', {
    holdUpdates: true,
  });
  await expect.poll(() => hub.updates.length).toBe(1);

  await page.keyboard.press('ArrowRight');

  await expect.poll(() => hub.updates.length).toBe(2);
  expect(hub.updates[0]).toMatchObject({ slide: 2, step: 0 });
  expect(hub.updates[1].slide * 100 + hub.updates[1].step).toBeGreaterThan(200);
  hub.releaseUpdates();
  await expect(page.getByTestId(`slide-${hub.updates[1].slide}`)).toBeVisible();
});

test('LivePlayer_WhenTheConnectionIsDown_ShouldFreezeTheMovesAndShowTheReconnectingNotice', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }), '', {
    holdJoin: true,
  });
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();
  await expect(page.getByTestId('slide-2')).toBeVisible();
  await expect(page.getByTestId('player-reconnecting')).toHaveCount(0);

  hub.drop();
  await expect(page.getByTestId('player-reconnecting')).toContainText('Reconnecting');
  await page.keyboard.press('ArrowRight');
  await page
    .getByTestId('player-next')
    .click({ force: true })
    .catch(() => undefined);
  await settle(page, 400);

  await expect(page.getByTestId('slide-2')).toBeVisible();
  expect(hub.updates).toEqual([]);
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.pushState(stateAt(4, { connected: [window1] }));
  hub.releasePresentationJoins();
  await expect(page.getByTestId('slide-4')).toBeVisible();
  await expect(page.getByTestId('player-reconnecting')).toHaveCount(0);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenAMovePublishFails_ShouldShowAMessageInTheChip', async ({ mount, page }) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();
  hub.fail('UpdatePresentation', 'boom');

  await page.keyboard.press('ArrowRight');

  await expect(page.getByTestId('live-chip-error')).toContainText('could not publish');
});

test('LivePlayer_WhenTheConnectionDropsAndAWindowMovedMeanwhile_ShouldAdoptItAndPublishNothing', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();

  hub.pushState(stateAt(3, { black: true, connected: [window1] }));
  await expect(page.getByTestId('slide-3')).toBeVisible();
  hub.drop();
  hub.pushState(stateAt(1, { black: true, connected: [window1] }));
  await expect.poll(() => hub.presentationJoins.length).toBe(2);

  await expect(page.getByTestId('slide-1')).toBeVisible();
  await settle(page, 400);
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenTheDeckEnds_ShouldLeaveThePresentationAndMoveLocally', async ({
  mount,
  page,
}) => {
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }));
  await expect(page.getByTestId('slide-2')).toBeVisible();

  await page.getByTestId('live-chip-end').click();
  await expect.poll(() => hub.leaves).toEqual([deckPlay.id]);
  await page.keyboard.press('ArrowRight');

  await expect(page.getByTestId('slide-3')).toBeVisible();
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenThePresentationRefusesTheJoin_ShouldShowAMessageInTheChip', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/decks/${deckPlay.id}/live`, (request) =>
    request.fulfill({ json: open }),
  );
  await stubDeckHub(page, {
    presentation: { state: stateAt(2), refuse: true },
    audience: { state: guestView('live').state },
  });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <Player deck={deckPlay} />
    </JoinProvider>,
  );

  await expect(page.getByTestId('live-chip-error')).toContainText('refused');
});

test('LivePlayer_WhenAKeyIsPressedBeforeTheJoinIsAnswered_ShouldPublishThatPosition', async ({
  mount,
  page,
}) => {
  // The page's clock stands still, so a slow machine can't run out the slow-join wait (1 s) before the press.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const hub = await mountLivePlayer(mount, page, untouched(), '', { holdJoin: true });
  await expect(page.getByTestId('player-connecting')).toHaveCount(0);

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('slide-2')).toBeVisible();
  // A release before the join reaches the hub finds nothing held, and the join then waits for ever.
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  hub.releasePresentationJoins();

  await expect
    .poll(() => hub.updates)
    .toEqual([{ slide: 2, step: 0, black: false, skipDeepDives: false }]);
  await expect(page.getByTestId('player')).toHaveAttribute('data-driving', 'true');
});

test('LivePlayer_WhenTheFirstJoinIsSlow_ShouldFreezeTheMovesAndShowAConnectingNoticeAfterAWhile', async ({
  mount,
  page,
}) => {
  // The page's clock stands still until the test runs it on, so the wait is 1 s of page time, not of the machine's.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  const hub = await mountLivePlayer(mount, page, stateAt(2, { connected: [window1] }), '', {
    holdJoin: true,
  });
  await expect.poll(() => hub.presentationJoins.length).toBe(1);
  await expect(page.getByTestId('player-connecting')).toHaveCount(0);

  await page.clock.runFor(1000);
  await expect(page.getByTestId('player-connecting')).toContainText('Connecting');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('slide-1')).toBeVisible();
  expect(hub.updates).toEqual([]);
  await expect(page.getByTestId('player-reconnecting')).toHaveCount(0);

  hub.releasePresentationJoins();
  await expect(page.getByTestId('slide-2')).toBeVisible();
  await expect(page.getByTestId('player-connecting')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('slide-3')).toBeVisible();
  expect(hub.updates).toEqual([{ slide: 3, step: 0, black: false, skipDeepDives: false }]);
});

test('LivePlayer_WhenTheFirstJoinKeepsFailing_ShouldKeepTheMovesFrozenAndSayItIsConnecting', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/decks/${deckPlay.id}/live`, (request) =>
    request.fulfill({ json: open }),
  );
  const hub = await stubDeckHub(page, {
    presentation: { state: stateAt(2, { connected: [window1] }) },
    audience: { state: guestView('live').state },
  });
  hub.fail('JoinPresentation', 'boom', { sticky: true });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <Player deck={deck} />
    </JoinProvider>,
  );

  await expect(page.getByTestId('player-connecting')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await settle(page, 400);
  await expect(page.getByTestId('slide-1')).toBeVisible();
  expect(hub.updates).toEqual([]);
});

test('LivePlayer_WhenThePresentationRefusesTheJoin_ShouldNotShowTheConnectingNotice', async ({
  mount,
  page,
}) => {
  await page.route(`**/api/decks/${deckPlay.id}/live`, (request) =>
    request.fulfill({ json: open }),
  );
  await stubDeckHub(page, {
    presentation: { state: stateAt(2), refuse: true },
    audience: { state: guestView('live').state },
  });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <Player deck={deckPlay} />
    </JoinProvider>,
  );

  await expect(page.getByTestId('live-chip-error')).toContainText('refused');
  await settle(page, 400);
  await expect(page.getByTestId('player-connecting')).toHaveCount(0);
});

// A quiz on slide 3, left at step 4 of 8 (SW-11 C7): a move onto it from another slide lands there, whatever it sends.
const quizDeck = {
  ...deck,
  slides: deck.slides.map((slide, i) => {
    if (i === 2) {
      return {
        ...slide,
        layout: 'quiz' as const,
        slots: QUIZ_SLOTS,
        surface: 'dark' as const,
        steps: 8,
      };
    }
    return { ...slide, steps: 0 };
  }),
} as DeckPlayView;

const address = (page: Page) => page.evaluate(() => window.location.hash);

async function mountOnAQuiz(
  mount: (component: React.JSX.Element) => Promise<unknown>,
  page: Page,
  from: number,
  options: { holdUpdates?: boolean } = {},
) {
  const hub = await mountLivePlayer(
    mount,
    page,
    stateAt(from, { connected: [window1] }),
    '',
    { ...options, quizLeftAt: { slide: 3, step: 4 } },
    quizDeck,
  );
  await expect(page.getByTestId(`slide-${from}`)).toBeVisible();
  return hub;
}

for (const [from, key, sent] of [
  [4, 'ArrowLeft', 8],
  [2, 'ArrowRight', 0],
] as const) {
  for (const presses of [1, 2]) {
    test(`LivePlayer_When${key}IsPressed${presses}TimesOntoAQuiz_ShouldDrawNothingNewAndSendOnce (from slide ${from})`, async ({
      mount,
      page,
    }) => {
      const hub = await mountOnAQuiz(mount, page, from, { holdUpdates: true });

      for (let press = 0; press < presses; press++) await page.keyboard.press(key);

      await expect.poll(() => hub.updates.length).toBe(1);
      await settle(page, 300);
      expect(hub.updates.map((update) => [update.slide, update.step])).toEqual([[3, sent]]);
      await expect(page.getByTestId(`slide-${from}`)).toBeVisible();
      await expect(page.getByTestId('slide-3')).toBeHidden();
      expect(await address(page)).toBe(`#${from}`);

      hub.releaseUpdates();

      await expect(page.getByTestId('slide-3')).toBeVisible();
      await expect.poll(() => address(page)).toBe('#3.4');
    });
  }
}

test('LivePlayer_WhenTheAnswerToAMoveOntoAQuizHasCome_ShouldGoOnFromTheStepItSays', async ({
  mount,
  page,
}) => {
  const hub = await mountOnAQuiz(mount, page, 4);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => address(page)).toBe('#3.4');

  await page.keyboard.press('ArrowRight');

  await expect.poll(() => address(page)).toBe('#3.5');
  expect(hub.updates.map((update) => [update.slide, update.step])).toEqual([
    [3, 8],
    [3, 5],
  ]);
});

test('LivePlayer_WhenAMoveOntoAQuizFails_ShouldFreeTheKeys', async ({ mount, page }) => {
  const hub = await mountOnAQuiz(mount, page, 4);
  hub.fail('UpdatePresentation', 'The server failed.');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => hub.updates.length).toBe(1);
  await expect(page.getByTestId('slide-4')).toBeVisible();

  await page.keyboard.press('ArrowLeft');

  await expect.poll(() => address(page)).toBe('#3.4');
  expect(hub.updates).toHaveLength(2);
});

test('LivePlayer_WhenTheConnectionIsLostDuringAMoveOntoAQuiz_ShouldNotStayLocked', async ({
  mount,
  page,
}) => {
  const hub = await mountOnAQuiz(mount, page, 4, { holdUpdates: true });
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => hub.updates.length).toBe(1);

  hub.drop();
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  await expect(page.getByTestId('player-reconnecting')).toHaveCount(0);
  await page.keyboard.press('ArrowLeft');

  await expect.poll(() => hub.updates.length).toBe(2);
});

// SW-614 C4: the move that seeds the player's own position is the only one that says so.
test('LivePlayer_WhenItSeedsItsPositionInADeckWithATimer_ShouldSayOpeningOnThatMoveOnly', async ({
  mount,
  page,
}) => {
  const timed = {
    ...deck,
    slides: deck.slides.map((slide) =>
      slide.number === 3 ? { ...slide, timer: slideTimer() } : slide,
    ),
  };
  const hub = await mountLivePlayer(
    mount,
    page,
    untouched({ connected: [audience] }),
    '#2',
    {},
    timed,
  );
  const seeded = { slide: 2, step: 0, black: false, skipDeepDives: false, opening: true };
  await expect.poll(() => hub.updates).toEqual([seeded]);

  await page.keyboard.press('End');

  await expect
    .poll(() => hub.updates)
    .toEqual([seeded, { slide: 6, step: 0, black: false, skipDeepDives: false }]);
});
