import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { PresenterView as DeckView } from '../../api/types';
import type { PresentationState } from '../../presentation/types';
import {
  COUNTDOWN_KEY,
  pausedWith,
  readyWith,
  runningWith,
  slideTimer,
} from '../../test-support/fixtures/countdown';
import {
  presentationControl,
  presentationState,
  presenterView,
} from '../../test-support/fixtures/presenting';
import { me } from '../../test-support/fixtures/screens';
import {
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
} from '../../test-support/phone';
import { notesInView } from '../../test-support/remoteInView';
import { deckId as liveDeckId, settled, stubRemote } from '../../test-support/remoteLive';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { OPEN_PRESENTER_IDS } from '../../openResponses/presenter/testIds';
import { COUNTDOWN_STRIP_TEST_IDS as IDS } from './testIds';

const MIN = 60_000;
const LEFT = 18 * MIN + 42_000;
const OTHER_KEY = 'f'.repeat(32);
const second = { ...slideTimer(), key: OTHER_KEY, limitMs: 4 * MIN, label: 'Scorecards' };
const SEND_FAILED = "That didn't reach the talk, so nothing changed. Try again.";

test.use(PHONE);

// Slide 8 has Lab 1, slide 5 its own timer, slide 7 none.
function timerView(): DeckView {
  const view = presenterView();
  view.slides[7].timer = slideTimer();
  view.slides[4].timer = second;
  view.slides[7].notes = 'Keep each slice under a week.\n'.repeat(12);
  return view;
}

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type Options = {
  state?: Partial<PresentationState>;
  view?: DeckView;
  holdCountdowns?: boolean;
  holdJoin?: boolean;
};

async function openRemote(
  mount: Mount,
  page: Page,
  { state = {}, view = timerView(), holdCountdowns, holdJoin }: Options = {},
) {
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  const start = presentationState({
    slide: 8,
    step: 0,
    timer: { state: 'paused', elapsedMs: 760000 },
    ...state,
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: start, holdCountdowns, holdJoin },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${view.id}/presenter`]: { json: view },
  });
  await stubPollControlApi(page, view.id, { polls: [] });
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${view.id}` } });
  if (holdJoin) {
    await expect.poll(() => hub.presentationJoins.length).toBe(1);
    hub.releasePresentationJoins();
  }
  await expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');
  await fontsLoaded(page);
  const push = (to: Partial<PresentationState>) =>
    hub.pushState({ ...start, seq: undefined, ...to });
  return { hub, push };
}

const sent = (command: string, key = COUNTDOWN_KEY) => ({ command, key });
const fold = (page: Page) => page.getByTestId(IDS.fold);
const unfold = async (page: Page) => {
  await fold(page).click();
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');
};
// Every press in one task, so none of them waits for an answer or the guard's time.
const pressAtOnce = (page: Page, ids: string[]) =>
  page.evaluate((wanted) => {
    for (const id of wanted) document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click();
  }, ids);
const labels = (page: Page) => page.getByTestId(IDS.strip).locator('button[data-button]');
// Stops the page's clock, so the guard's time passes only when the test says so. The clock is installed at 0, and this
// is past anything the mount takes, short of the 30 s without a word after which SignalR drops the stub.
const holdClock = (page: Page) => page.clock.pauseAt(20_000);
// A press that was taken would be in flight and marked busy, so once nothing is, what was sent has arrived.
const answered = (page: Page) =>
  expect(page.getByTestId(IDS.strip).locator('[aria-busy]')).toHaveCount(0);

test('CountdownStrip_WhenACountdownRuns_ShouldFoldToOneLineAndOpenToItsButtons', async ({
  mount,
  page,
}) => {
  await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  await expect(fold(page)).toHaveText('Countdown · paused at 18:42');
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(labels(page)).toHaveCount(0);
  await expectTouchSize(fold(page));

  await unfold(page);
  await expect(page.getByTestId(IDS.time)).toHaveText('18:42');
  await expect(page.getByTestId(IDS.under)).toHaveText('of 25 min');
  await expect(page.getByTestId(IDS.chip)).toHaveText('Paused');
  await expect(page.getByTestId(IDS.right)).toHaveText('Lab 1 · 25 min');
  await expect(labels(page)).toHaveText(['Resume', '− 1 min', '+ 1 min', 'Reset']);
  for (const button of await labels(page).all()) await expectTouchSize(button);

  await fold(page).click();
  await expect(labels(page)).toHaveCount(0);
});

test('CountdownStrip_WhenItsSlideHasATimerAndNothingCounts_ShouldSayReady', async ({
  mount,
  page,
}) => {
  await openRemote(mount, page, {});
  await expect(fold(page)).toHaveText('Countdown · ready, 25:00');
  await unfold(page);
  await expect(labels(page)).toHaveText(['Start', '− 1 min', '+ 1 min']);
});

test('CountdownStrip_WhenTheDeckHasNoTimer_ShouldDrawNothingAndMoveNothing', async ({
  mount,
  page,
}) => {
  await openRemote(mount, page, { view: presenterView() });
  await expect(page.getByTestId('speaker-next')).toBeVisible();
  await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
  await expect(page.locator('fieldset')).toBeHidden();
});

test('CountdownStrip_WhenTheTimeIsUp_ShouldOfferMoreResetAndClear', async ({ mount, page }) => {
  await openRemote(mount, page, { state: { countdown: runningWith(0) } });
  await expect(fold(page)).toHaveText('Countdown · time’s up');
  await unfold(page);
  await expect(labels(page)).toHaveText(['+ 1 min', 'Reset', 'Clear']);
  await expect(page.getByTestId(IDS.note)).toHaveText('The room sees “Time’s up”');
});

test('CountdownStrip_WhenButtonsArePressed_ShouldSendTheirCommandsAndKeys', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {
    state: { slide: 5, countdown: pausedWith(LEFT) },
  });
  await unfold(page);
  await expect(page.getByTestId(IDS.note)).toHaveText('The room doesn’t see it here');
  await expect(page.getByTestId(IDS.waiting)).toHaveText(
    'This slide has its own countdown, 4 min.',
  );
  await expect(page.getByTestId(IDS.replace)).toHaveText('End Lab 1 and start it');
  await expectTouchSize(page.getByTestId(IDS.replace));

  await page.getByTestId(IDS.start).click();
  await page.getByTestId(IDS.subtract).click();
  await page.getByTestId(IDS.add).click();
  await page.getByTestId(IDS.reset).click();
  await page.getByTestId(IDS.replace).click();
  await expect
    .poll(() => hub.countdowns)
    .toEqual([
      sent('start'),
      sent('subtract'),
      sent('add'),
      sent('reset'),
      sent('replace', OTHER_KEY),
    ]);
});

test('CountdownStrip_WhenTheButtonsStayTheSame_ShouldTakeEveryPress', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  await unfold(page);
  await pressAtOnce(page, [IDS.add, IDS.add, IDS.add, IDS.subtract, IDS.start]);
  await expect
    .poll(() => hub.countdowns)
    .toEqual([sent('add'), sent('add'), sent('add'), sent('subtract'), sent('start')]);
});

test('CountdownStrip_WhenStartIsTappedTwice_ShouldNotPauseAtOnce', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page, {});
  await unfold(page);
  await holdClock(page);
  hub.setCountdownReply(runningWith(LEFT));
  await page.getByTestId(IDS.start).click();
  await expect(page.getByTestId(IDS.pause)).toBeVisible();
  await answered(page);

  // The second tap of the two lands on Pause, and one on the line would fold the strip.
  await page.getByTestId(IDS.pause).click();
  await fold(page).click();
  await answered(page);
  expect(hub.countdowns).toEqual([sent('start')]);
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');

  await page.clock.runFor(500);
  await page.getByTestId(IDS.pause).click();
  await expect.poll(() => hub.countdowns).toEqual([sent('start'), sent('pause')]);
});

test('CountdownStrip_WhenMoreTimeIsTappedTwiceAtZero_ShouldNotPause', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub } = await openRemote(mount, page, { state: { countdown: runningWith(0) } });
  await unfold(page);
  await holdClock(page);
  hub.setCountdownReply(runningWith(MIN));
  await page.getByTestId(IDS.add).click();
  await expect(page.getByTestId(IDS.pause)).toBeVisible();

  // Pause is where + 1 min was.
  await page.clock.runFor(400);
  await page.getByTestId(IDS.pause).click();
  await answered(page);
  expect(hub.countdowns).toEqual([sent('add')]);

  await page.clock.runFor(500);
  await pressAtOnce(page, [IDS.add, IDS.add]);
  await expect.poll(() => hub.countdowns).toEqual([sent('add'), sent('add'), sent('add')]);
});

test('CountdownStrip_WhenTheButtonsChangeUnderTheThumb_ShouldIgnoreClearForAMoment', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page, {
    state: { countdown: pausedWith(LEFT) },
  });
  await unfold(page);
  await holdClock(page);
  push({ countdown: runningWith(0) });
  // The time ran out under the thumb: Clear is where another button was.
  await page.getByTestId(IDS.clear).click();
  await answered(page);
  expect(hub.countdowns).toEqual([]);

  await page.clock.runFor(500);
  await page.getByTestId(IDS.clear).click();
  await expect.poll(() => hub.countdowns).toEqual([sent('clear')]);
});

test('CountdownStrip_WhenAMinuteOrLessIsLeft_ShouldTurnMinusOneOff', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { state: { countdown: pausedWith(MIN) } });
  await unfold(page);
  await expect(page.getByTestId(IDS.subtract)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(IDS.add)).not.toHaveAttribute('aria-disabled', 'true');
  await pressAtOnce(page, [IDS.subtract, IDS.add]);
  await expect.poll(() => hub.countdowns).toEqual([sent('add')]);
});

test('CountdownStrip_WhenAnotherPhoneHasControl_ShouldBeOff', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  await unfold(page);
  hub.pushPresentationControl(presentationControl());
  await expect(page.getByTestId(IDS.start)).toBeDisabled();
  await expect(fold(page)).toBeDisabled();
  for (const button of await labels(page).all()) await expect(button).toBeDisabled();
  await expect(page.getByTestId(IDS.start)).toHaveCSS('border-top-style', 'dashed');
  await pressAtOnce(page, [IDS.start, IDS.add]);
  await expect(page.getByTestId(IDS.time)).toHaveText('18:42');
  expect(hub.countdowns).toEqual([]);
});

test('CountdownStrip_WhenTheConnectionIsDown_ShouldTurnTheButtonsOffAndKeepCounting', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {
    state: { countdown: runningWith(LEFT) },
    holdJoin: true,
  });
  await unfold(page);
  hub.drop();
  await expect(page.getByTestId('speaker-reconnecting')).toBeVisible();
  for (const button of await labels(page).all())
    await expect(button).toHaveAttribute('aria-disabled', 'true');
  const at = await page.getByTestId(IDS.time).textContent();
  await expect(page.getByTestId(IDS.time)).not.toHaveText(at!);
  await pressAtOnce(page, [IDS.pause, IDS.add]);
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  hub.releasePresentationJoins();
  await expect(page.getByTestId(IDS.add)).not.toHaveAttribute('aria-disabled', 'true');
  expect(hub.countdowns).toEqual([]);
});

test('CountdownStrip_WhenTheConnectionDropsWithPressesWaiting_ShouldSayItAndSendNoMore', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {
    state: { countdown: runningWith(LEFT) },
    holdCountdowns: true,
  });
  await unfold(page);
  await pressAtOnce(page, [IDS.add, IDS.add, IDS.pause]);
  await expect.poll(() => hub.countdowns).toEqual([sent('add')]);
  hub.drop();
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
  await expect(page.getByTestId('speaker-reconnecting')).toHaveCount(0);
  await expect(page.getByTestId(IDS.pause)).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
  expect(hub.countdowns).toEqual([sent('add')]);
});

test('CountdownStrip_WhenAPressFails_ShouldSaySoAndOpenUntilOneWorks', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  await unfold(page);
  hub.fail('SetCountdown', 'Not presenting');
  // Folded before the answer is back.
  await pressAtOnce(page, [IDS.start, IDS.fold]);
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'true');
  await page.getByTestId(IDS.add).click();
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

test('CountdownStrip_WhenAWaitingPressGoesOut_ShouldKeepTheMessageOfALaterFailure', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {
    state: { countdown: pausedWith(LEFT) },
    holdCountdowns: true,
  });
  await unfold(page);
  await pressAtOnce(page, [IDS.add, IDS.add]);
  await expect.poll(() => hub.countdowns.length).toBe(1);
  hub.fail('UpdatePresentation', 'Not presenting');
  await page.getByTestId('speaker-next').click();
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
  hub.releaseCountdowns();
  await expect.poll(() => hub.countdowns.length).toBe(2);
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
});

test('CountdownStrip_WhenItsSlideComesBackAfterAFailedStart_ShouldStayFolded', async ({
  mount,
  page,
}) => {
  const { hub, push } = await openRemote(mount, page, {});
  await unfold(page);
  hub.fail('SetCountdown', 'Not presenting');
  await page.getByTestId(IDS.start).click();
  await expect(page.getByTestId('speaker-error')).toHaveText(SEND_FAILED);
  await fold(page).click();
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  await page.getByTestId('speaker-next').click();
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);

  push({ slide: 7 });
  await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
  push({ slide: 8 });
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
});

test('CountdownStrip_WhenTheTalkMovedOnAsStartWasPressed_ShouldDrawWhatComesBack', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {});
  await unfold(page);
  hub.setCountdownReply(runningWith(LEFT, { key: OTHER_KEY, label: 'Scorecards' }));
  await page.getByTestId(IDS.start).click();
  await expect(page.getByTestId(IDS.right)).toHaveText('Scorecards · on slide 5');
  await expect(page.getByTestId(IDS.pause)).toBeVisible();
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

test('CountdownStrip_WhenAPressedButtonChangesOrGoes_ShouldKeepFocusNearby', async ({
  mount,
  page,
}) => {
  const { hub } = await openRemote(mount, page, {});
  await unfold(page);
  hub.setCountdownReply(runningWith(LEFT));
  await page.getByTestId(IDS.start).press('Enter');
  await expect(page.getByTestId(IDS.pause)).toBeFocused();

  hub.setCountdownReply(readyWith(25 * MIN));
  await expect(async () => {
    await page.getByTestId(IDS.reset).press('Enter');
    await expect(page.getByTestId(IDS.start)).toBeFocused({ timeout: 400 });
  }).toPass();

  hub.setCountdownReply(runningWith(0));
  await expect(async () => {
    await page.getByTestId(IDS.start).press('Enter', { timeout: 400 });
    await expect(page.getByTestId(IDS.clear)).toBeVisible({ timeout: 400 });
  }).toPass();
});

test('CountdownStrip_WhenClearTakesTheStrip_ShouldGiveFocusToNext', async ({ mount, page }) => {
  const { hub } = await openRemote(mount, page, {
    state: { slide: 7, countdown: runningWith(0) },
  });
  await unfold(page);
  hub.setCountdownReply(null);
  await expect(async () => {
    await page.getByTestId(IDS.clear).press('Enter', { timeout: 400 });
    await expect(page.getByTestId(IDS.strip)).toHaveCount(0, { timeout: 400 });
  }).toPass();
  await expect(page.getByTestId('speaker-next')).toBeFocused();
});

test('CountdownStrip_WhenReadAloud_ShouldNotChangeEverySecondUnlessFocused', async ({
  mount,
  page,
}) => {
  await openRemote(mount, page, { state: { countdown: runningWith(LEFT) } });
  await expect(fold(page)).toHaveAccessibleName(/^Countdown, 18 minutes (4[0-2] seconds )?left$/);
  const heard = (await fold(page).getAttribute('aria-label'))!;
  const shown = (await fold(page).textContent())!;
  await expect(fold(page)).not.toHaveText(shown);
  await expect(fold(page)).toHaveAccessibleName(heard);
  await fold(page).focus();
  await expect(fold(page)).not.toHaveAccessibleName(heard);
});

test('CountdownStrip_WhenTheTimeStandsStill_ShouldSayTheTimeItShows', async ({ mount, page }) => {
  const view = timerView();
  const { hub, push } = await openRemote(mount, page, { view });
  await expect(fold(page)).toHaveAccessibleName('Countdown, ready, 25 minutes');

  view.slides[7].timer = { ...slideTimer(), limitMs: 10 * MIN };
  hub.push({ type: 'deckChanged', deckId: view.id });
  await expect(fold(page)).toHaveText('Countdown · ready, 10:00');
  await expect(fold(page)).toHaveAccessibleName('Countdown, ready, 10 minutes');

  push({ countdown: pausedWith(LEFT) });
  await expect(fold(page)).toHaveAccessibleName('Countdown, paused at 18 minutes 42 seconds');
  // Resumed and paused again while the phone was away, in the same minute.
  push({ countdown: pausedWith(18 * MIN + 10_000) });
  await expect(fold(page)).toHaveAccessibleName('Countdown, paused at 18 minutes 10 seconds');
});

test('CountdownStrip_WhenThePhoneWakes_ShouldShowWhatItKnewUntilTheNewState', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page, {
    state: { countdown: runningWith(LEFT) },
    holdJoin: true,
  });
  await unfold(page);
  await holdClock(page);
  const known = await page.getByTestId(IDS.time).textContent();
  expect(known).toMatch(/^18:\d\d$/);

  await page.evaluate(() => void document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  await expect(page.getByTestId(IDS.time)).toHaveText(known!);

  // Ten minutes on, by the server.
  push({ countdown: runningWith(8 * MIN) });
  await expect(page.getByTestId(IDS.time)).toHaveText('8:00');
  // The join's answer was made before that, so it changes nothing.
  hub.releasePresentationJoins();
  await expect(page.getByTestId(IDS.time)).toHaveText('8:00');
});

test('CountdownStrip_WhenTheRemoteDrawsTheNowSlide_ShouldFollowTheCountdown', async ({
  mount,
  page,
}) => {
  const { push } = await openRemote(mount, page, {
    state: { countdown: pausedWith(LEFT) },
  });
  const now = page.getByTestId('speaker-now');
  await expect(now.getByTestId('slide-countdown-time')).toHaveText('18:42');
  push({ countdown: pausedWith(12 * MIN) });
  await expect(now.getByTestId('slide-countdown-time')).toHaveText('12:00');
});

test.describe('320x568', () => {
  test.use(SMALL_PHONE);

  for (const [width, height] of [
    [320, 568],
    [320, 640],
    // Just past where the height rule once ended.
    [390, 701],
  ]) {
    test(`CountdownStrip_WhenBesideAPollAndTheQuestionsAt${width}x${height}_ShouldLeaveTwoLinesOfNotes`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const hub = await stubRemote(page, true);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${liveDeckId}` } });
      await settled(page, true);
      hub.pushState({
        ...presentationState({ slide: 9, timer: { state: 'paused', elapsedMs: 760000 } }),
        seq: undefined,
        countdown: runningWith(LEFT),
      });
      await expect(fold(page)).toContainText('left');
      await expectTouchSize(fold(page));
      expect((await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
      await expectUncovered(page.getByTestId('speaker-next'));
      await expectNoSidewaysScroll(page);
    });
  }

  test('CountdownStrip_WhenTextIsTwiceTheSize_ShouldWrapWithoutCuttingAWord', async ({
    mount,
    page,
  }) => {
    await openRemote(mount, page, { state: { slide: 5, countdown: pausedWith(LEFT) } });
    await unfold(page);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    // The status line above is wider than 320 px at this size without the strip too, so the strip is measured itself.
    const strip = page.getByTestId(IDS.strip);
    expect(await strip.evaluate((s) => s.scrollWidth - s.clientWidth)).toBeLessThanOrEqual(0);
    const box = (await strip.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    for (const button of [...(await labels(page).all()), page.getByTestId(IDS.replace)]) {
      await button.scrollIntoViewIfNeeded();
      await expectTouchSize(button);
      expect(await button.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
});

test('CountdownStrip_WhenADeckWithoutATimerHasThreeStrips_ShouldLeaveTheSlideItsWidth', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await stubRemote(page, true);
  // A poll's slide whose open-response read fails draws that strip's message, between the poll's and the questions'.
  await page.route(`**/api/decks/${liveDeckId}/slides/9/response`, (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${liveDeckId}` } });
  await settled(page, true);
  await expect(page.getByTestId(OPEN_PRESENTER_IDS.error)).toBeVisible();
  await expect(page.locator('fieldset > section')).toHaveCount(3);
  await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
  expect((await page.getByTestId('speaker-now').boundingBox())!.width).toBe(358);
});

test.describe('held sideways', () => {
  test.use(SIDEWAYS);

  test('CountdownStrip_WhenHeldSideways_ShouldShowItsButtonsBesideTheSlide', async ({
    mount,
    page,
  }) => {
    await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
    await unfold(page);
    for (const button of await labels(page).all()) {
      await button.scrollIntoViewIfNeeded();
      await expectTouchSize(button);
    }
    await expectUncovered(page.getByTestId('speaker-next'));
    await expectNoSidewaysScroll(page);
  });
});

for (const [name, state, open] of [
  ['folded', { countdown: pausedWith(LEFT) }, false],
  ['open', { countdown: pausedWith(LEFT) }, true],
  ['up', { countdown: runningWith(0) }, true],
  ['waiting', { slide: 5, countdown: pausedWith(LEFT) }, true],
] as const) {
  test(`screenshot: CountdownStrip ${name}`, async ({ mount, page }) => {
    await openRemote(mount, page, { state });
    if (open) await unfold(page);
    await expect(page.getByTestId(IDS.strip)).toHaveScreenshot(`countdown-strip-${name}.png`);
  });
}

const SENTENCE = 'The big screen can’t play the chime yet. Click on it once.';
const blocked = pausedWith(LEFT, { soundBlocked: true });

test('CountdownStrip_WhenTheBigScreenIsBlocked_ShouldStayFoldedAndMarkItsLine', async ({
  mount,
  page,
}) => {
  const { push } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  const mark = page.getByTestId(IDS.soundMark);
  const marked = 'Countdown, paused at 18 minutes 42 seconds, chime blocked';
  const staysFolded = async () => {
    await expect(mark).toBeVisible();
    await expect(fold(page)).toHaveAccessibleName(marked);
    await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  };
  await expect(mark).toHaveCount(0);

  push({ countdown: blocked });
  await staysFolded();
  await expect(fold(page)).toHaveText('Countdown · paused at 18:42');
  await expect(page.getByTestId(IDS.sound)).toHaveCount(0);

  // Open, the sentence says it, and the line needs no mark.
  await unfold(page);
  await expect(page.getByTestId(IDS.sound)).toHaveText(SENTENCE);
  await expect(mark).toHaveCount(0);
  await expect(fold(page)).toHaveAccessibleName('Countdown, paused at 18 minutes 42 seconds');
  await fold(page).click();
  await staysFolded();

  // Away to a slide without a timer and back.
  push({ slide: 7, countdown: undefined });
  await expect(page.getByTestId(IDS.strip)).toHaveCount(0);
  push({ countdown: blocked });
  await staysFolded();

  // The big screen's connection drops, which takes its report, and it says it again.
  push({ countdown: pausedWith(LEFT) });
  await expect(mark).toHaveCount(0);
  await expect(fold(page)).toHaveAccessibleName('Countdown, paused at 18 minutes 42 seconds');
  push({ countdown: blocked });
  await staysFolded();
});

test('CountdownStrip_WhenTheBigScreenIsClicked_ShouldTakeAPressAtOnce', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { hub, push } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
  await unfold(page);
  await holdClock(page);

  // The clock stands still, so a press held back for a moment would never be sent.
  push({ countdown: blocked });
  await expect(page.getByTestId(IDS.sound)).toBeVisible();
  await page.getByTestId(IDS.add).click();
  push({ countdown: pausedWith(LEFT) });
  await expect(page.getByTestId(IDS.sound)).toHaveCount(0);
  await page.getByTestId(IDS.add).click();
  await expect.poll(() => hub.countdowns).toEqual([sent('add'), sent('add')]);
});

// The mark adds no height to the strip, costs no line of notes, and leaves the time on the screen and in its box.
async function expectMarkTakesNoRoom(page: Page, block: () => void) {
  const height = async () => (await fold(page).boundingBox())!.height;
  const before = { height: await height(), lines: (await notesInView(page)).lines };
  expect(before.lines).toBeGreaterThanOrEqual(2);

  block();
  await expect(page.getByTestId(IDS.soundMark)).toBeVisible();
  await expect(fold(page)).toHaveAttribute('aria-expanded', 'false');
  expect({ height: await height(), lines: (await notesInView(page)).lines }).toEqual(before);
  // The time is drawn whole, on one line, inside the button.
  const time = await fold(page).evaluate((button) => {
    const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
    const text = walker.nextNode() as Text;
    const at = text.data.search(/\d+:\d\d/);
    const range = document.createRange();
    range.setStart(text, at);
    range.setEnd(text, at + text.data.slice(at).split(' ')[0].length);
    const box = button.getBoundingClientRect();
    const rects = [...range.getClientRects()];
    return {
      lines: rects.length,
      inside: rects.every(
        (r) =>
          r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom,
      ),
    };
  });
  expect(time).toEqual({ lines: 1, inside: true });
  await expectTouchSize(fold(page));
  await expectUncovered(page.getByTestId('speaker-next'));
  await expectNoSidewaysScroll(page);
}

for (const [width, height] of [
  [320, 568],
  [390, 664],
]) {
  test.describe(`blocked at ${width}x${height}`, () => {
    test.use({ hasTouch: true, viewport: { width, height } });

    test(`CountdownStrip_WhenBlockedAloneAt${width}x${height}_ShouldTakeNoMoreRoom`, async ({
      mount,
      page,
    }) => {
      const { push } = await openRemote(mount, page, { state: { countdown: pausedWith(LEFT) } });
      await expect(fold(page)).toContainText('18:42');
      await expectMarkTakesNoRoom(page, () => push({ countdown: blocked }));
    });

    test(`CountdownStrip_WhenBlockedBesideAPollAndTheQuestionsAt${width}x${height}_ShouldTakeNoMoreRoom`, async ({
      mount,
      page,
    }) => {
      const hub = await stubRemote(page, true);
      await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${liveDeckId}` } });
      await settled(page, true);
      const push = (countdown: PresentationState['countdown']) =>
        hub.pushState({
          ...presentationState({ slide: 9, timer: { state: 'paused', elapsedMs: 760000 } }),
          seq: undefined,
          countdown,
        });
      push(pausedWith(LEFT));
      await expect(fold(page)).toContainText('18:42');
      await expectMarkTakesNoRoom(page, () => push(blocked));
    });
  });
}

test('screenshot: CountdownStrip blocked', async ({ mount, page }) => {
  await openRemote(mount, page, { state: { countdown: blocked } });
  await expect(page.getByTestId(IDS.soundMark)).toBeVisible();
  await expect(page.getByTestId(IDS.strip)).toHaveScreenshot('countdown-strip-blocked.png');
});
