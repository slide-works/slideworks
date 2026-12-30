import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { CAPTIONS_TEST_IDS as CAPTIONS } from '../../captions/testIds';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import type { AudienceState } from '../../guest/audienceEvents';
import { GuestFollowing } from '../../guest/GuestFollowing';
import { GuestScreens } from '../../guest/GuestScreens';
import { GuestShell } from '../../guest/GuestShell';
import { LISTEN_TEST_IDS as LISTEN } from '../../guest/listen/testIds';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { SafeAreaHarness } from '../../test-support/listen/SafeAreaHarness';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import { OPEN_RESPONSE_TEST_IDS as OPEN } from '../../openResponses/testIds';
import { stubOpenResponses } from '../../openResponses/stubOpenResponses';
import { POLL_CARD_TEST_IDS, pollOptionTestId } from '../../polls/testIds';
import {
  guestPausedWith,
  guestRunningWith,
  guestSlideTimer,
  readyHere,
} from '../../test-support/fixtures/countdown';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { guestPoll, pollActivity } from '../../test-support/fixtures/pollStates';
import {
  expectNoSidewaysScroll,
  fontsLoaded,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import type { Countdown } from '../types';
import { GUEST_COUNTDOWN_TEST_IDS as IDS } from './testIds';

const PHONE_390 = { width: 390, height: 844 };
const TABLET = { width: 890, height: 626 };

test.use({ viewport: PHONE_390 });

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type Guest = Countdown & { here: boolean };

const view = guestView('live');
const current = view.state.current!;
const noListening = () => Promise.resolve();

// A clock that arrived "later" than any time the page reaches never ticks, so a picture holds still.
const frozen = (countdown: Guest): Guest => ({
  ...countdown,
  clock: countdown.clock && { ...countdown.clock, receivedAt: 1e12 },
});

const WIDE = 'W'.repeat(24);

// Its text is wider than its box, so it ends in an ellipsis. By fractions of a pixel: scrollWidth rounds them away.
const cut = (target: Locator) =>
  target.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.01;
  });

const running = (leftMs: number, here = true) => frozen(guestRunningWith(leftMs, here));

const stateWith = (countdown?: Guest, over: Partial<AudienceState> = {}): AudienceState => ({
  ...view.state,
  current: countdown?.here ? { ...current, timer: guestSlideTimer() } : current,
  ...(countdown && { countdown }),
  ...over,
});

// fill, as GuestScreens gives it: a sideways phone sizes the slide from the screen's height.
const following = (state: AudienceState) => (
  <GuestShell fill>
    <GuestFollowing view={view} state={state} status="live" setListening={noListening} />
  </GuestShell>
);

const id = (page: Page, testId: string) => page.getByTestId(testId);
const box = async (target: Locator) => (await target.boundingBox())!;
const card = (page: Page) => id(page, IDS.card);
const strip = (page: Page) => id(page, IDS.strip);

async function expectNoCountdown(page: Page) {
  await expect(card(page)).toHaveCount(0);
  await expect(strip(page)).toHaveCount(0);
  await expect(id(page, IDS.chip)).toHaveCount(0);
}

for (const [name, countdown] of [
  ['there is no countdown', undefined],
  ['another slide’s is ready', frozen({ ...readyHere(), here: false })],
] as const) {
  test(`Guest_When${name.replaceAll(' ', '')}_ShouldSeeTodaysPage`, async ({ mount, page }) => {
    await mount(following(stateWith(countdown)));

    await expect(id(page, GUEST_TEST_IDS.activityWaiting)).toBeVisible();
    await expectNoCountdown(page);
  });
}

// C8's own-slide column: the card takes the waiting card's place.
for (const [name, countdown, phase, time, state] of [
  ['ready', frozen(readyHere()), 'ready', '25:00', 'Starts when Sam Rivera does'],
  ['running', running(1_122_000), 'running', '18:42', 'left'],
  ['paused', frozen(guestPausedWith(728_000)), 'paused', '12:08', 'Paused'],
  ['in its last minute', running(47_000), 'last', '0:47', 'Last minute'],
  ['up', running(0), 'up', 'Time’s up', 'Back to Sam Rivera'],
] as const) {
  test(`Guest_WhenItsOwnCountdownIs ${name}_ShouldSeeTheCard`, async ({ mount, page }) => {
    await mount(following(stateWith(countdown)));

    await expect(card(page)).toHaveAttribute('data-phase', phase);
    await expect(card(page)).toContainText('Lab 1');
    await expect(id(page, IDS.time)).toHaveText(time);
    await expect(id(page, IDS.state)).toHaveText(state);
    await expect(id(page, IDS.bar)).toHaveCount(phase === 'up' ? 0 : 1);
    await expect(id(page, GUEST_TEST_IDS.activityWaiting)).toHaveCount(0);
    await expect(strip(page)).toHaveCount(0);
  });
}

// C8's other-slide column: the strip stands above the slide's own card.
for (const [name, countdown, phase, time, state] of [
  ['running', running(1_122_000, false), 'running', '18:42', 'left'],
  ['paused', frozen(guestPausedWith(728_000, false)), 'paused', '12:08', 'Paused'],
  ['in its last minute', running(47_000, false), 'last', '0:47', 'Last minute'],
  ['up', running(0, false), 'up', 'Time’s up', null],
] as const) {
  test(`Guest_WhenAnotherSlidesCountdownIs ${name}_ShouldSeeTheStripOverTheWaitingCard`, async ({
    mount,
    page,
  }) => {
    await mount(following(stateWith(countdown)));
    await fontsLoaded(page);

    await expect(strip(page)).toHaveAttribute('data-phase', phase);
    await expect(strip(page)).toContainText('Lab 1');
    await expect(id(page, IDS.time)).toHaveText(time);
    if (state) await expect(id(page, IDS.state)).toHaveText(state);
    else await expect(id(page, IDS.state)).toHaveCount(0);
    await expect(card(page)).toHaveCount(0);
    const waiting = id(page, GUEST_TEST_IDS.activityWaiting);
    await expect(waiting).toBeVisible();
    expect((await box(strip(page))).y).toBeLessThan((await box(waiting)).y);
    // One row at 390 px.
    expect((await box(strip(page))).height).toBe(36);
  });
}

test('Guest_WhenTheLabelIsMissing_ShouldSeeTheTimeAlone', async ({ mount, page }) => {
  await mount(following(stateWith({ ...running(60_000), label: undefined })));

  await expect(id(page, IDS.time)).toBeVisible();
  await expect(id(page, IDS.label)).toHaveCount(0);
});

test('Guest_WhenTheLobbyOrTheEndShows_ShouldSeeNoCountdown', async ({ mount, page }) => {
  for (const phase of ['lobby', 'ended'] as const) {
    const screen = await mount(
      <GuestScreens
        view={guestView(phase)}
        state={audienceState({ phase, current: null, countdown: running(60_000) })}
        status="live"
        onRetry={() => undefined}
        setListening={noListening}
      />,
    );
    await expect(id(page, GUEST_TEST_IDS[phase])).toBeVisible();
    await expectNoCountdown(page);
    await screen.unmount();
  }
});

test('Guest_WhenTheyGiveUpAndGoOffline_ShouldSeeNoCountdown', async ({ mount, page }) => {
  await mount(
    <GuestScreens
      view={view}
      state={stateWith(running(60_000))}
      status="offline"
      onRetry={() => undefined}
      setListening={noListening}
    />,
  );

  await expect(id(page, GUEST_TEST_IDS.offline)).toBeVisible();
  await expectNoCountdown(page);
});

// The whole page over the stub hub, where the page stamps the clock as it arrives.
async function live(page: Page, mount: Mount, state: AudienceState) {
  await page.clock.install();
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(id(page, GUEST_TEST_IDS.following)).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  let seq = state.seq;
  const push = (next: AudienceState) =>
    hub.pushAudienceEvent({ ...next, seq: (seq += 1), type: 'audienceState' });
  return { hub, push };
}

// A second at a time, with a turn of the page's event loop after each, so React draws what each tick leaves, as it
// does outside a test.
async function advance(page: Page, ms: number) {
  for (let done = 0; done < ms; done += 1_000) {
    await page.clock.runFor(Math.min(1_000, ms - done));
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(null);
        }),
    );
  }
}

// Every change of what the screen reader is given, in order.
async function listen(page: Page) {
  const said = id(page, IDS.announce);
  await expect(said).toHaveText('');
  await said.evaluate((region) => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver(() => heard.push(region.textContent ?? '')).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

test('Guest_WhenTheyWatchItRunOut_ShouldHearEachMomentOnceAndAgainAfterMoreTime', async ({
  mount,
  page,
}) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);
  push(stateWith(guestRunningWith(62_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);

  await advance(page, 5_000);
  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  // The stub hub sends no keep-alives, so a clock run past 30 s rejoins: the last seconds are pushed instead.
  push(stateWith(guestRunningWith(3_000)));
  await advance(page, 5_000);
  await expect(id(page, IDS.announce)).toHaveText('Time’s up');
  await advance(page, 5_000);
  expect(await heard()).toEqual(['One minute left', 'Time’s up']);

  // + 1 min at zero.
  push(stateWith(guestRunningWith(60_000)));
  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  push(stateWith(guestRunningWith(3_000)));
  await advance(page, 5_000);
  await expect(id(page, IDS.announce)).toHaveText('Time’s up');
  expect(await heard()).toEqual(['One minute left', 'Time’s up', 'One minute left', 'Time’s up']);
});

for (const [name, leftMs] of [
  ['in the last minute', 30_000],
  ['up', 0],
] as const) {
  test(`Guest_WhenTheyArrive ${name}_ShouldHearNothing`, async ({ mount, page }) => {
    await live(page, mount, stateWith(guestRunningWith(leftMs)));

    await expect(card(page)).toBeVisible();
    await page.clock.runFor(3_000);

    await expect(id(page, IDS.announce)).toHaveText('');
  });
}

test('Guest_WhenAStateJumpsPastTheMoment_ShouldHearNothing', async ({ mount, page }) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);

  push(stateWith(guestRunningWith(20_000)));
  await expect(card(page)).toHaveAttribute('data-phase', 'last');
  await expect(id(page, IDS.announce)).toHaveText('');
  push(stateWith(guestRunningWith(600_000)));
  await expect(card(page)).toHaveAttribute('data-phase', 'running');
  push(stateWith(guestRunningWith(0)));
  await expect(card(page)).toHaveAttribute('data-phase', 'up');

  await expect(id(page, IDS.announce)).toHaveText('');
  expect(await heard()).toEqual([]);
});

// A state that travelled longer than the one before puts the clock back a little, across the moment again.
for (const [words, before, late, latePhase] of [
  ['One minute left', 61_000, 60_300, 'running'],
  ['Time’s up', 1_000, 500, 'last'],
] as const) {
  test(`Guest_WhenALateStatePutsTheClockBackAfter ${words}_ShouldHearItOnce`, async ({
    mount,
    page,
  }) => {
    const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
    const heard = await listen(page);
    push(stateWith(guestRunningWith(before)));
    await expect(id(page, IDS.time)).toHaveText(/^(1:0\d|0:0\d)$/);
    await advance(page, 2_000);
    await expect(id(page, IDS.announce)).toHaveText(words);

    push(stateWith(guestRunningWith(late)));
    await expect(card(page)).toHaveAttribute('data-phase', latePhase);
    await advance(page, 2_000);

    await expect(card(page)).toHaveAttribute('data-phase', latePhase === 'last' ? 'up' : 'last');
    expect(await heard()).toEqual([words]);
  });
}

// The late state leaves the clock just above the moment, and more time then moves it on within the same phase.
test('Guest_WhenMoreTimeFollowsALateState_ShouldHearTheMomentAgain', async ({ mount, page }) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 2_000);
  push(stateWith(guestRunningWith(60_300)));
  await expect(card(page)).toHaveAttribute('data-phase', 'running');

  push(stateWith(guestRunningWith(120_000)));
  await expect(id(page, IDS.announce)).toHaveText('');
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 2_000);

  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  expect(await heard()).toEqual(['One minute left', '', 'One minute left']);
});

test('Guest_WhenMoreTimeIsGivenInTheLastSeconds_ShouldHearTheMomentAgain', async ({
  mount,
  page,
}) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 2_000);
  push(stateWith(guestRunningWith(1_000)));
  await expect(id(page, IDS.time)).toHaveText('0:01');

  // + 1 min with a second left: just above the moment again.
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.announce)).toHaveText('');
  await advance(page, 2_000);

  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  expect(await heard()).toEqual(['One minute left', '', 'One minute left']);
});

// Zero passes unseen, so the warning's words go and more time says them again.
test('Guest_WhenTheyMissZeroAndMoreTimeIsGiven_ShouldHearTheWarningAgain', async ({
  mount,
  page,
}) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 2_000);
  await expect(id(page, IDS.announce)).toHaveText('One minute left');

  push(stateWith(guestRunningWith(0)));
  await expect(card(page)).toHaveAttribute('data-phase', 'up');
  await expect(id(page, IDS.announce)).toHaveText('');
  push(stateWith(guestRunningWith(60_000)));

  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  expect(await heard()).toEqual(['One minute left', '', 'One minute left']);
});

test('Guest_WhenMoreTimeIsGivenWhilePausedAtTheEnd_ShouldHearTheWarningAgain', async ({
  mount,
  page,
}) => {
  const { push } = await live(page, mount, stateWith(guestRunningWith(600_000)));
  const heard = await listen(page);
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 2_000);
  await expect(id(page, IDS.announce)).toHaveText('One minute left');

  push(stateWith(guestPausedWith(2_000)));
  await expect(id(page, IDS.time)).toHaveText('0:02');
  push(stateWith(guestPausedWith(62_000)));
  await expect(id(page, IDS.time)).toHaveText('1:02');
  await expect(id(page, IDS.announce)).toHaveText('');
  push(stateWith(guestRunningWith(62_000)));
  await expect(id(page, IDS.state)).toHaveText('left');
  await advance(page, 3_000);

  await expect(id(page, IDS.announce)).toHaveText('One minute left');
  expect(await heard()).toEqual(['One minute left', '', 'One minute left']);
});

// C8: on its own slide with something to answer, the countdown is drawn as another slide's is.
const activity = pollActivity('open', { pick: 'one', max: null });
const room = {
  round: 'r1',
  questions: 'open' as const,
  names: true,
  reactions: true,
  listRevision: 1,
};
const answering: [string, Partial<AudienceState>, string][] = [
  ['a poll', { activity }, 'poll'],
  ['a word cloud', {}, 'word-cloud'],
  ['an open question', {}, 'open-text'],
  ['the Q&A', { room }, 'qa'],
];

for (const [name, over, layout] of answering) {
  const on = (countdown: Guest) =>
    stateWith(countdown, {
      ...over,
      current: {
        ...current,
        layout,
        slots: { question: activity.question, options: activity.options },
      } as typeof current,
    });

  for (const [what, countdown, shown] of [
    ['running', running(1_122_000), 1],
    ['ready', frozen(readyHere()), 0],
  ] as const) {
    test(`Guest_WhenItsOwnSlideHas ${name}And ItIs ${what}_Should${shown ? '' : 'Not'}SeeTheStrip`, async ({
      mount,
      page,
    }) => {
      await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
      await live(page, mount, on(countdown));
      await expect(id(page, IDS.announce)).toHaveCount(1);

      await expect(strip(page)).toHaveCount(shown);
      await expect(card(page)).toHaveCount(0);
      await expect(id(page, IDS.chip)).toHaveCount(0);
    });
  }
}

test('Guest_WhenItRunsOutWhileReconnecting_ShouldSayTimesUpBesideTheNotice', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const countdown = guestRunningWith(5_000);
  countdown.clock!.receivedAt = await page.evaluate(() => performance.now());
  await mount(
    <GuestScreens
      view={view}
      state={stateWith(countdown)}
      status="reconnecting"
      onRetry={() => undefined}
      setListening={noListening}
    />,
  );
  await expect(id(page, GUEST_TEST_IDS.reconnecting)).toBeVisible();

  await advance(page, 7_000);

  await expect(id(page, IDS.time)).toHaveText('Time’s up');
  await expect(id(page, IDS.announce)).toHaveText('Time’s up');
  await expect(id(page, GUEST_TEST_IDS.reconnecting)).toBeVisible();
});

test('Guest_WhenTheirLanguageChangesMidRun_ShouldKeepTheTimeAndTheWordsSaid', async ({
  mount,
  page,
}) => {
  const state = stateWith(guestRunningWith(600_000));
  const { hub, push } = await live(page, mount, state);
  await expect(id(page, IDS.time)).toHaveText(/^(10:00|9:5\d)$/);
  push(stateWith(guestRunningWith(61_000)));
  await expect(id(page, IDS.time)).toHaveText(/^1:0/);
  await advance(page, 3_000);
  await expect(id(page, IDS.announce)).toHaveText('One minute left');

  // The switch's answer carries the countdown as it is by then.
  hub.setLanguageReply({ ...stateWith(guestRunningWith(57_000)), seq: state.seq + 2 });
  await id(page, GUEST_TEST_IDS.languageChip).click();
  await id(page, GUEST_TEST_IDS.languageOption).filter({ hasText: 'Deutsch' }).click();

  await expect(id(page, IDS.state)).toHaveText('Letzte Minute');
  await expect(id(page, IDS.time)).toHaveText(/^0:5\d$/);
  await expect(id(page, IDS.announce)).toHaveText('One minute left');
});

test('Guest_WhenTheirCardBecomesAStripAsAPollArrives_ShouldKeepTheStateAndAnswerThePoll', async ({
  mount,
  page,
}) => {
  const activity = pollActivity('open', { pick: 'upTo', max: 3 });
  const { push } = await live(page, mount, stateWith(guestRunningWith(47_000)));
  await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
  await expect(card(page)).toHaveAttribute('data-phase', 'last');

  push(
    stateWith(guestRunningWith(47_000, false), {
      current: {
        ...current,
        index: 4,
        layout: 'poll',
        slots: { question: activity.question, options: activity.options },
      },
      activity,
    }),
  );

  await expect(strip(page)).toHaveAttribute('data-phase', 'last');
  await expect(card(page)).toHaveCount(0);
  await fontsLoaded(page);
  expect((await box(strip(page))).height).toBe(36);
  const option = id(page, pollOptionTestId(1));
  await option.check();
  // Ticking redraws the strip, not the card.
  await advance(page, 5_000);
  await expect(option).toBeChecked();
  await expect(id(page, POLL_CARD_TEST_IDS.send)).toBeEnabled();
  await expect(id(page, IDS.time)).toHaveText(/^0:[34]\d$/);
  await id(page, POLL_CARD_TEST_IDS.send).click();
  await expect(option).toBeChecked();
});

test('Guest_WhenTheyTypeUnderTheStrip_ShouldKeepTheirWords', async ({ mount, page }) => {
  const state = stateWith(guestRunningWith(600_000, false), {
    current: { ...current, layout: 'word-cloud', slots: { question: 'One word for today?' } },
  });
  await page.clock.install();
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await stubOpenResponses(page, {
    slide: current.index,
    view: {
      kind: 'word-cloud',
      question: 'One word for today?',
      phase: 'open',
      round: 'round_1',
      number: 1,
      revision: 1,
      revealed: false,
      guests: 0,
      mineWords: [],
    },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const input = id(page, OPEN.input).first();
  await input.fill('guardrail');

  await page.clock.runFor(5_000);

  await expect(input).toHaveValue('guardrail');
  await expect(strip(page)).toBeVisible();
});

test.describe('held sideways', () => {
  test.use(SIDEWAYS);

  const black = (countdown: Guest) =>
    stateWith(countdown, { current: { ...current, black: true, timer: guestSlideTimer() } });

  for (const [name, state, shown] of [
    ['another slide’s runs', stateWith(running(1_122_000, false)), true],
    ['its own runs', stateWith(running(1_122_000)), false],
    ['its own runs behind a black screen', black(running(1_122_000)), true],
    ['another slide’s is ready', stateWith(frozen({ ...readyHere(), here: false })), false],
    ['its own timer is removed', stateWith(running(1_122_000), { current }), true],
  ] as const) {
    test(`Guest_WhenSidewaysAnd ${name}_Should${shown ? '' : 'Not'}SeeTheChip`, async ({
      mount,
      page,
    }) => {
      await mount(following(state));

      if (shown) await expect(id(page, IDS.chip)).toContainText('18:42');
      else await expect(id(page, GUEST_TEST_IDS.slide)).toBeVisible();
      await expect(id(page, IDS.chip)).toHaveCount(shown ? 1 : 0);
      await expect(card(page)).toBeHidden();
      await expect(strip(page)).toBeHidden();
    });
  }

  // Another slide's ready countdown reaches a slide with a timer of its own, without its label (C3).
  test('Guest_WhenAnotherSlidesIsReadyBehindABlackScreenWithATimer_ShouldSeeAndHearNothing', async ({
    mount,
    page,
  }) => {
    const ready = { ...readyHere(), here: false, label: undefined };
    const state = stateWith(ready, {
      current: { ...current, black: true, timer: guestSlideTimer() },
    });
    const { push } = await live(page, mount, state);
    const heard = await listen(page);
    push(state);
    await advance(page, 3_000);

    await expect(id(page, GUEST_TEST_IDS.slide)).toHaveAttribute('data-black', 'true');
    await expectNoCountdown(page);
    await expect(id(page, IDS.announce)).toHaveText('');
    expect(await heard()).toEqual([]);
  });

  // With no bar beside the slide the listening pill sits in a top corner, at the end of the chips' row.
  for (const size of [
    { width: 667, height: 375 },
    { width: 640, height: 360 },
  ]) {
    for (const status of ['listening', 'paused'] as const) {
      for (const [side, insets] of [
        ['right', { left: 0, right: 0 }],
        ['left', { left: 0, right: 20 }],
      ] as const) {
        for (const [poll, over] of [
          ['WithAPoll', { activity }],
          ['Alone', {}],
        ] as const) {
          test(`Guest_WhenSidewaysAt${size.width}And${status}PillOnThe ${side} ${poll}_ShouldSeeThePillUncovered`, async ({
            mount,
            page,
          }) => {
            await page.setViewportSize(size);
            // A long label, so that the row reaches the end the pill is at.
            const state = stateWith({ ...running(47_000, false), label: WIDE }, over);
            // A poll's card needs the audience connection.
            await stubDeckHub(page, { audience: { state } });
            await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
            await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
            await mount(
              <AudienceHarness code="482913" view={view}>
                <SafeAreaHarness {...insets}>
                  <FakeListenProvider overrides={{ shown: true, status, language: 'th' }}>
                    {following(state)}
                  </FakeListenProvider>
                </SafeAreaHarness>
              </AudienceHarness>,
            );
            await fontsLoaded(page);

            const pill = await box(id(page, LISTEN.rail));
            const chips = [await box(id(page, IDS.chip))];
            if (poll === 'WithAPoll') chips.push(await box(id(page, LISTEN.pollChip)));
            expect(pill.y).toBeLessThan(20);
            for (const chip of chips) {
              if (side === 'right') expect(chip.x + chip.width).toBeLessThanOrEqual(pill.x);
              else expect(chip.x).toBeGreaterThanOrEqual(pill.x + pill.width);
              expect(chip.x).toBeGreaterThanOrEqual(0);
              expect(chip.x + chip.width).toBeLessThanOrEqual(size.width);
            }
          });
        }
      }
    }
  }

  test('Guest_WhenSidewaysAndItsOwnPollSlidesIsReady_ShouldNotSeeTheChip', async ({
    mount,
    page,
  }) => {
    await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
    await live(page, mount, stateWith(frozen(readyHere()), { activity, current }));

    await expect(id(page, LISTEN.pollChip)).toBeVisible();
    await expect(id(page, IDS.chip)).toHaveCount(0);
  });

  // The longest words the two chips have, on the narrowest phones held sideways.
  for (const locale of ['en-US', 'es-ES', 'nl-NL', 'pt-BR', 'fr-FR', 'ms-MY', 'id-ID']) {
    test.describe(`in ${locale}`, () => {
      test.use({ locale });

      for (const size of [
        { width: 667, height: 375 },
        { width: 568, height: 320 },
      ]) {
        test(`Guest_WhenSidewaysAt${size.width}WithAPollOpen_ShouldSeeBothChipsInOneRow`, async ({
          mount,
          page,
        }) => {
          await page.setViewportSize(size);
          const long = (label: string) =>
            stateWith({ ...guestRunningWith(47_000, false), warnMs: 90_000, label }, { activity });
          await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
          const { push } = await live(page, mount, long('Lab 1'));
          await expect(page.locator('html')).toHaveAttribute(
            'lang',
            new RegExp(`^${locale.slice(0, 2)}`),
          );
          const chip = id(page, IDS.chip);

          for (const label of ['Lab 1', WIDE]) {
            push(long(label));
            await expect(chip.getByTestId(IDS.label)).toHaveText(label);
            await fontsLoaded(page);

            const poll = await box(id(page, LISTEN.pollChip));
            const own = await box(chip);
            expect(own.x).toBeGreaterThanOrEqual(poll.x + poll.width);
            expect(poll.x).toBeGreaterThanOrEqual(0);
            expect(own.x + own.width).toBeLessThanOrEqual(size.width);
            // Inside the chip's padding, and the time is whole.
            for (const part of [IDS.time, IDS.state]) {
              const inner = await box(chip.getByTestId(part));
              expect(inner.x + inner.width).toBeLessThanOrEqual(own.x + own.width - 11.5);
            }
            expect(await cut(chip.getByTestId(IDS.time))).toBe(false);
            // The label gives way, so the state is read whole.
            expect(await cut(chip.getByTestId(IDS.state))).toBe(false);
            expect(await cut(chip.getByTestId(IDS.label))).toBe(label === WIDE);
          }
        });
      }
    });
  }

  test.describe('in German', () => {
    test.use({ locale: 'de-DE' });

    test('Guest_WhenSidewaysWithAPollOpen_ShouldSeeBothChipsApart', async ({ mount, page }) => {
      const activity = pollActivity('open', { pick: 'one', max: null });
      const state = stateWith(guestRunningWith(47_000, false), { activity });
      await live(page, mount, state);
      await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
      await expect(id(page, IDS.chip).getByTestId(IDS.state)).toHaveText('Letzte Minute');
      await fontsLoaded(page);

      const poll = await box(id(page, LISTEN.pollChip));
      const chip = await box(id(page, IDS.chip));
      expect(chip.x).toBeGreaterThanOrEqual(poll.x + poll.width);
      expect(chip.x + chip.width).toBeLessThanOrEqual(740);
    });
  });
});

test('Guest_WhenInTwoPanes_ShouldFindTheStripAboveTheCardInItsColumn', async ({ mount, page }) => {
  await page.setViewportSize(TABLET);
  await mount(following(stateWith(running(1_122_000, false))));
  await expect(id(page, GUEST_TEST_IDS.paneRight)).toHaveCount(1);
  await fontsLoaded(page);

  const waiting = await box(id(page, GUEST_TEST_IDS.activity));
  const top = await box(strip(page));
  expect(top.height).toBe(36);
  expect(top.x).toBeCloseTo(waiting.x, 0);
  expect(top.width).toBeCloseTo(waiting.width, 0);
  expect(top.y + top.height).toBeLessThanOrEqual(waiting.y);
});

test('Guest_WhenInTwoPanes_ShouldSeeTheWholeCard', async ({ mount, page }) => {
  await page.setViewportSize(TABLET);
  await mount(following(stateWith(running(1_122_000))));
  await fontsLoaded(page);

  await expect(card(page)).toBeInViewport({ ratio: 1 });
});

// No word is cut in two: each is drawn on one line.
const brokenWords = (target: Locator) =>
  target.evaluate((root) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const segments = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? '';
      for (const { segment, index, isWordLike } of segments.segment(text)) {
        if (!isWordLike) continue;
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + segment.length);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        // A label cut with an ellipsis is on one line.
        if (tops.size > 1) broken.push(segment);
      }
    }
    return broken;
  });

for (const locale of ['en-US', 'de-DE', 'th-TH']) {
  test.describe(`${locale} on a small phone`, () => {
    test.use({ ...SMALL_PHONE, locale });

    for (const percent of [100, 200]) {
      for (const [name, countdown] of [
        ['ready card', readyHere()],
        ['last card', guestRunningWith(47_000)],
        ['up card', guestRunningWith(0)],
        ['paused strip', guestPausedWith(728_000, false)],
        ['last strip', guestRunningWith(47_000, false)],
        ['up strip', guestRunningWith(0, false)],
      ] as const) {
        test(`fits the ${name} at ${percent}% text`, async ({ mount, page }) => {
          // The whole page, which reads the phone's language.
          await live(page, mount, stateWith({ ...countdown, label: WIDE }));
          await expect(page.locator('html')).toHaveAttribute(
            'lang',
            new RegExp(`^${locale.slice(0, 2)}`),
          );
          await page.evaluate((size) => {
            document.documentElement.style.fontSize = `${size}%`;
          }, percent);
          await fontsLoaded(page);
          const target = countdown.here ? card(page) : strip(page);
          await expect(target).toBeVisible();

          await expectNoSidewaysScroll(page);
          expect(await brokenWords(target)).toEqual([]);
          // Nothing in it is cut off; the label ends in an ellipsis.
          const outside = await target.evaluate((root) => {
            const frame = root.getBoundingClientRect();
            return [...root.querySelectorAll('p, b, span')].filter((el) => {
              const own = el.getBoundingClientRect();
              return (
                own.left < frame.left - 0.5 ||
                own.right > frame.right + 0.5 ||
                own.top < frame.top - 0.5 ||
                own.bottom > frame.bottom + 0.5 ||
                (!el.matches('[class*=truncate]') &&
                  el.scrollWidth > el.clientWidth + 1 &&
                  el.clientWidth > 0)
              );
            }).length;
          });
          expect(outside).toBe(0);
          // It takes its own room: the progress line above it is clear of it.
          const progress = await box(id(page, GUEST_TEST_IDS.progress));
          expect((await box(target)).y).toBeGreaterThanOrEqual(progress.y + progress.height - 0.5);
        });
      }
    }
  });
}

test('Guest_WhenCaptionsAndTheStripShareASmallPhone_ShouldNotOverlapThem', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const state = stateWith(running(47_000, false));
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect.poll(() => hub.audienceJoins.length, { timeout: 15_000 }).toBeGreaterThan(0);
  hub.pushAudienceEvent(captionsState('pausedLeftApp', { state: 'live', pausedBy: null }));
  hub.pushAudienceEvent(captionLine('finalTranslated'));
  const captions = id(page, CAPTIONS.guestStrip);
  await expect(captions).toBeVisible();
  await fontsLoaded(page);

  const top = await box(strip(page));
  const below = await box(captions);
  // The captions stand above the card's place, and so above the strip.
  expect(top.y).toBeGreaterThanOrEqual(below.y + below.height);
});

for (const [name, size, countdown] of [
  ['running', PHONE_390, running(1_122_000)],
  ['last', PHONE_390, running(47_000)],
  ['up', PHONE_390, running(0)],
  ['ready', PHONE_390, frozen(readyHere())],
  ['paused', PHONE_390, frozen(guestPausedWith(728_000))],
  ['strip', PHONE_390, running(1_122_000, false)],
  ['two-panes', TABLET, running(1_122_000)],
  ['sideways', SIDEWAYS.viewport, running(1_122_000, false)],
] as const) {
  test(`screenshot: guest countdown ${name}`, async ({ mount, page }) => {
    await page.setViewportSize(size);
    await mount(following(stateWith(countdown)));
    await fontsLoaded(page);
    await expect(id(page, GUEST_TEST_IDS.slide).getByTestId('slide-3')).toHaveCount(1);

    await expect(page).toHaveScreenshot(`guest-countdown-${name}.png`, {
      animations: 'disabled',
    });
  });
}

test('screenshot: guest countdown strip over a poll', async ({ mount, page }) => {
  const activity = pollActivity('open', { pick: 'one', max: null });
  // A paused one reads the same however long the page takes.
  const state = stateWith(guestPausedWith(728_000, false), { activity });
  await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  await stubPollApi(page, { view: { ...guestPoll('notAnswered'), activity } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(id(page, POLL_CARD_TEST_IDS.card)).toBeVisible({ timeout: 15_000 });
  await fontsLoaded(page);

  await expect(page).toHaveScreenshot('guest-countdown-strip-poll.png', { animations: 'disabled' });
});
