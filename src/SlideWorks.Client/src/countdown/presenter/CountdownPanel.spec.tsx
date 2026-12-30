import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { PresenterView as DeckView } from '../../api/types';
import { POLL_PANEL_TEST_IDS } from '../../polls/testIds';
import { QA_PANEL_TEST_IDS } from '../../qa/testIds';
import {
  COUNTDOWN_KEY,
  pausedWith,
  readyWith,
  runningWith,
  slideTimer,
} from '../../test-support/fixtures/countdown';
import { presenterView as deckView } from '../../test-support/fixtures/presenting';
import { openPresenterWindow, presenterWindowRoute } from '../../test-support/openPresenterWindow';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import { countdownKey } from '../countdownKey';
import { phaseOf } from '../phase';
import { presenterView, type PresenterInput } from '../presenterView';
import type { Countdown, CountdownRequest } from '../types';
import { CountdownPanel } from './CountdownPanel';
import { COUNTDOWN_PANEL_TEST_IDS as IDS } from './testIds';

const MIN = 60_000;
const LEFT = 18 * MIN + 42_000;
const OTHER_KEY = 'f'.repeat(32);
const second = { ...slideTimer(), key: OTHER_KEY, limitMs: 4 * MIN, label: 'Scorecards' };
const NONE: string[] = [];

// Slide 8 has Lab 1, slide 5 its own timer, slide 7 none.
const slides = [{ number: 5, timer: second }, { number: 7 }, { number: 8, timer: slideTimer() }];

const input = (countdown: Countdown | null, leftMs: number | null, slide = 8): PresenterInput => ({
  countdown,
  phase: countdown && leftMs !== null ? phaseOf(countdown, leftMs) : null,
  leftMs,
  slides,
  slide,
});

function panel(
  row: PresenterInput,
  { connected = true, onCommand = (() => {}) as (request: CountdownRequest) => void } = {},
) {
  return (
    <div className="w-[420px] bg-[#0a0e16] p-4 text-[13px] text-[#e2e8f0]">
      <CountdownPanel
        view={presenterView(row)!}
        phase={row.phase ?? undefined}
        connected={connected}
        busy={NONE}
        error=""
        keyC={countdownKey(row) !== null}
        onCommand={onCommand}
      />
    </div>
  );
}

// Every row of C6 that has a panel: what it says, its buttons in order, its note and what waits.
type Row = {
  name: string;
  row: PresenterInput;
  chip: string;
  right: string;
  time: string;
  under: string;
  buttons: string[];
  note?: string;
  waiting?: [line: string, button: string];
};
const CHANGE = ['− 1 min', '+ 1 min'];
const RUNNING = ['Pause', ...CHANGE, 'Reset'];
const HIDDEN = 'The room doesn’t see it here';
const OWN = 'This slide has its own countdown, 4 min.';
const rows: Row[] = [
  {
    name: 'NoCountdown',
    row: input(null, null),
    chip: 'Ready',
    right: 'Lab 1 · 25 min',
    time: '25:00',
    under: 'from the slide',
    buttons: ['Start', ...CHANGE],
  },
  {
    name: 'AnotherSlidesIsOnlyReady',
    row: input(readyWith(25 * MIN), 25 * MIN, 5),
    chip: 'Ready',
    right: 'Scorecards · 4 min',
    time: '4:00',
    under: 'from the slide',
    buttons: ['Start', ...CHANGE],
  },
  {
    name: 'ReadyAndChanged',
    row: input(readyWith(26 * MIN), 26 * MIN),
    chip: 'Ready',
    right: 'Lab 1 · 25 min',
    time: '26:00',
    under: 'of 26 min',
    buttons: ['Start', ...CHANGE],
  },
  {
    name: 'Running',
    row: input(runningWith(LEFT), LEFT),
    chip: 'Running',
    right: 'Lab 1 · 25 min',
    time: '18:42',
    under: 'of 25 min',
    buttons: RUNNING,
  },
  {
    name: 'Paused',
    row: input(pausedWith(LEFT), LEFT),
    chip: 'Paused',
    right: 'Lab 1 · 25 min',
    time: '18:42',
    under: 'of 25 min',
    buttons: ['Resume', ...CHANGE, 'Reset'],
  },
  {
    name: 'LastMinute',
    row: input(runningWith(47_000), 47_000),
    chip: 'Last minute',
    right: 'Lab 1 · 25 min',
    time: '0:47',
    under: 'of 25 min',
    buttons: RUNNING,
  },
  {
    name: 'Up',
    row: input(runningWith(0), 0),
    chip: 'Time’s up',
    right: 'Lab 1 · 25 min',
    time: '0:00',
    under: 'of 25 min',
    buttons: ['+ 1 min', 'Reset', 'Clear'],
    note: 'The room sees “Time’s up”',
  },
  {
    name: 'ElsewhereOnASlideWithoutOne',
    row: input(runningWith(LEFT), LEFT, 7),
    chip: 'Running',
    right: 'Lab 1 · on slide 8',
    time: '18:42',
    under: 'of 25 min',
    buttons: RUNNING,
    note: HIDDEN,
  },
  {
    name: 'ElsewhereOnASlideWithItsOwn',
    row: input(pausedWith(LEFT), LEFT, 5),
    chip: 'Paused',
    right: 'Lab 1 · on slide 8',
    time: '18:42',
    under: 'of 25 min',
    buttons: ['Resume', ...CHANGE, 'Reset'],
    note: HIDDEN,
    waiting: [OWN, 'End Lab 1 and start it'],
  },
];

for (const { name, row, chip, right, time, under, buttons, note, waiting } of rows) {
  test(`CountdownPanel_When${name}_ShouldSayItAndGiveItsButtons`, async ({ mount, page }) => {
    await mount(panel(row));
    await expect(page.getByTestId(IDS.heading)).toHaveText('Countdown');
    await expect(page.getByTestId(IDS.chip)).toHaveText(chip);
    await expect(page.getByTestId(IDS.right)).toHaveText(right);
    await expect(page.getByTestId(IDS.time)).toHaveText(time);
    await expect(page.getByTestId(IDS.under)).toHaveText(under);
    await expect(page.getByTestId(IDS.keys)).toHaveText(name === 'Up' ? [] : ['C start or pause']);
    await expect(page.getByTestId(IDS.panel).getByRole('button')).toHaveText([
      ...buttons,
      ...(waiting ? [waiting[1]] : []),
    ]);
    await expect(page.getByTestId(IDS.note)).toHaveText(note ? [note] : []);
    await expect(page.getByTestId(IDS.waiting)).toHaveText(waiting ? [waiting[0]] : []);
    await expect(page.locator('[aria-live] [data-testid=countdown-panel-time]')).toHaveCount(0);
    await expect(page.locator('[aria-live="polite"]')).toHaveText(chip);
  });
}

test('CountdownPanel_WhenAButtonIsPressed_ShouldSendItsCommandAndItsSlidesKey', async ({
  mount,
  page,
}) => {
  const sent: CountdownRequest[] = [];
  await mount(panel(input(pausedWith(LEFT), LEFT, 5), { onCommand: (c) => sent.push(c) }));
  for (const id of [IDS.start, IDS.subtract, IDS.add, IDS.reset, IDS.replace])
    await page.getByTestId(id).click();
  await expect
    .poll(() => sent)
    .toEqual([
      { command: 'start', key: COUNTDOWN_KEY },
      { command: 'subtract', key: COUNTDOWN_KEY },
      { command: 'add', key: COUNTDOWN_KEY },
      { command: 'reset', key: COUNTDOWN_KEY },
      { command: 'replace', key: OTHER_KEY },
    ]);
});

test('CountdownPanel_WhenAMinuteOrLessIsLeft_ShouldHaveOnlyMinusOneOff', async ({
  mount,
  page,
}) => {
  await mount(panel(input(runningWith(MIN), MIN)));
  await expect(page.getByTestId(IDS.subtract)).toBeDisabled();
  await expect(page.getByTestId(IDS.add)).toBeEnabled();
  await expect(page.getByTestId(IDS.pause)).toBeEnabled();
});

// The presenter window over the stub hub: slide 8 has Lab 1 and slide 5 its own timer, on screen is slide 8.
function timerView(): DeckView {
  const view = deckView();
  view.slides[7].timer = slideTimer();
  view.slides[4].timer = second;
  return view;
}

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type WindowOptions = Parameters<typeof openPresenterWindow>[1] & { countdown?: Countdown };

async function open(mount: Mount, page: Page, { countdown, ...options }: WindowOptions = {}) {
  const window = await openPresenterWindow(page, { view: timerView(), ...options });
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect(page.getByTestId('presenter-now')).toBeVisible();
  await expect(page.getByTestId('presenter-page')).toBeFocused();
  const push = (to: { slide?: number; countdown?: Countdown }) =>
    window.hub.pushState({ ...window.state, seq: undefined, ...to });
  if (countdown) {
    push({ countdown });
    await expect(page.getByTestId(IDS.time)).not.toHaveText('25:00');
  }
  return { ...window, push };
}

const sent = (command: string, key = COUNTDOWN_KEY) => ({ command, key });
// The test ids among those given, in document order.
const orderOf = (page: Page, ids: string[]) =>
  page.evaluate(
    (wanted) =>
      [...document.querySelectorAll('[data-testid]')]
        .map((element) => element.getAttribute('data-testid')!)
        .filter((id) => wanted.includes(id)),
    ids,
  );

test('PresenterWindow_WhenCIsPressed_ShouldStartThenPauseTheCountdown', async ({ mount, page }) => {
  const { hub } = await open(mount, page);
  hub.setCountdownReply(runningWith(LEFT));
  await page.keyboard.press('c');
  await expect(page.getByTestId(IDS.chip)).toHaveText('Running');
  hub.setCountdownReply(pausedWith(LEFT));
  await page.keyboard.press('C');
  await expect(page.getByTestId(IDS.chip)).toHaveText('Paused');
  expect(hub.countdowns).toEqual([sent('start'), sent('pause')]);
});

test('PresenterWindow_WhenCIsHeldTypedOrModified_ShouldSendOnce', async ({ mount, page }) => {
  const { hub } = await open(mount, page);
  await page.keyboard.press('Control+c');
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help')).toBeVisible();
  await page.keyboard.press('c');
  await page.keyboard.press('Escape');
  await page.keyboard.press('o');
  await page.keyboard.press('c');
  await page.keyboard.press('o');
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
  });
  await page.keyboard.press('c');
  await page.evaluate(() => (document.activeElement as HTMLElement).remove());
  expect(hub.countdowns).toEqual([]);
  // The second keydown of a key that is down is a repeat.
  await page.keyboard.down('c');
  await page.keyboard.down('c');
  await page.keyboard.up('c');
  await expect.poll(() => hub.countdowns).toEqual([sent('start')]);
});

test('PresenterWindow_WhenTimeIsUp_ShouldSendNothingForC', async ({ mount, page }) => {
  const { hub } = await open(mount, page, { countdown: runningWith(0) });
  await page.keyboard.press('c');
  await expect(page.getByTestId(IDS.tool)).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId(IDS.tool).click();
  await page.keyboard.press('b');
  await expect.poll(() => hub.updates.length).toBe(1);
  expect(hub.countdowns).toEqual([]);
});

test('PresenterWindow_WhenCFollowsNextBeforeTheAnswer_ShouldSendTheKeyLastDrawn', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, { holdUpdates: true });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('c');
  await expect.poll(() => hub.countdowns).toEqual([sent('start')]);
});

test('PresenterWindow_WhenAnotherSlideCounts_ShouldPauseItWithCAndNotEndIt', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page, { countdown: runningWith(LEFT) });
  push({ slide: 5, countdown: runningWith(LEFT) });
  await expect(page.getByTestId(IDS.right)).toHaveText('Lab 1 · on slide 8');
  await page.keyboard.press('c');
  await expect.poll(() => hub.countdowns).toEqual([sent('pause')]);
});

test('PresenterWindow_WhenACallIsUnanswered_ShouldIgnoreASecondPressAndCountEachMinute', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, {
    countdown: runningWith(LEFT),
    holdCountdowns: true,
  });
  const pause = page.getByTestId(IDS.pause);
  await pause.click();
  await expect(pause).toHaveAttribute('aria-busy', 'true');
  await pause.click();
  await page.keyboard.press('c');
  await page.getByTestId(IDS.add).click();
  await page.getByTestId(IDS.add).click();
  await expect(page.getByTestId(IDS.add)).not.toHaveAttribute('aria-busy', 'true');
  // One call after the other: the minutes wait for the pause's answer.
  expect(hub.countdowns).toEqual([sent('pause')]);
  for (const count of [2, 3]) {
    hub.releaseCountdowns();
    await expect.poll(() => hub.countdowns.length).toBe(count);
  }
  hub.releaseCountdowns();
  await expect(pause).not.toHaveAttribute('aria-busy', 'true');
  expect(hub.countdowns).toEqual([sent('pause'), sent('add'), sent('add')]);
});

test('PresenterWindow_WhenACallFails_ShouldSaySoInThePanelUntilOneWorks', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page);
  hub.fail('SetCountdown', 'Not presenting');
  await page.getByTestId(IDS.start).click();
  const error = page.getByTestId(IDS.panel).getByRole('alert');
  await expect(error).toHaveText(
    "Couldn't change the countdown. Check your connection and try again.",
  );
  await page.getByTestId(IDS.add).click();
  await expect(error).toHaveCount(0);
});

test('PresenterWindow_WhenTheConnectionDropsWithPressesWaiting_ShouldSayItAndSendNoMore', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, {
    countdown: runningWith(LEFT),
    holdCountdowns: true,
  });
  await page.getByTestId(IDS.add).click();
  await page.getByTestId(IDS.add).click();
  const pause = page.getByTestId(IDS.pause);
  await pause.click();
  await expect(pause).toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => hub.countdowns).toEqual([sent('add')]);

  hub.drop();
  const error = page.getByTestId(IDS.panel).getByRole('alert');
  await expect(error).toBeVisible();
  await expect(page.getByTestId('presenter-reconnecting')).toHaveCount(0);
  await expect(pause).toBeEnabled();
  await expect(pause).not.toHaveAttribute('aria-busy', 'true');
  await expect(error).toBeVisible();
  expect(hub.countdowns).toEqual([sent('add')]);
});

test('PresenterWindow_WhenACallFailsWithAPressWaiting_ShouldKeepTheLineUntilANewPressWorks', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, { countdown: runningWith(LEFT) });
  // The next call fails, the one after it would work.
  hub.fail('SetCountdown', 'Not presenting');
  // Both in one task, so the minute is pressed before the pause's answer is back.
  await page.evaluate(
    (ids) => {
      for (const id of ids) document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click();
    },
    [IDS.pause, IDS.add],
  );
  const error = page.getByTestId(IDS.panel).getByRole('alert');
  await expect(error).toBeVisible();
  // A later command that does go out, so anything sent before it has arrived.
  await page.getByTestId(IDS.reset).click();
  await expect.poll(() => hub.countdowns).toEqual([sent('pause'), sent('reset')]);
  await expect(error).toHaveCount(0);
});

test('PresenterWindow_WhenAnotherSlidesPanelOpens_ShouldNotShowTheOldFailure', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page);
  hub.fail('SetCountdown', 'Not presenting');
  await page.getByTestId(IDS.start).click();
  const error = page.getByTestId(IDS.panel).getByRole('alert');
  await expect(error).toBeVisible();
  push({ slide: 7 });
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  push({ slide: 5 });
  await expect(page.getByTestId(IDS.right)).toHaveText('Scorecards · 4 min');
  await expect(error).toHaveCount(0);
});

test('PresenterWindow_WhenTheCountdownsSlideIsDeleted_ShouldKeepThePanelAndItsButtons', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, { countdown: runningWith(LEFT) });
  const edited = timerView();
  edited.slides.splice(7, 1);
  edited.slides.forEach((slide, at) => (slide.number = at + 1));
  const path = `/api/decks/${edited.id}/presenter`;
  await page.unroute(`**${path}`);
  await stubApi(page, { [path]: { json: edited } });
  hub.push({ type: 'DeckChanged', deckId: edited.id, revision: 2 });

  await expect(page.getByTestId('presenter-count')).toHaveText('8 / 15');
  for (const id of [IDS.pause, IDS.subtract, IDS.add, IDS.reset])
    await expect(page.getByTestId(id)).toBeEnabled();
  await page.getByTestId(IDS.pause).click();
  await expect.poll(() => hub.countdowns).toEqual([sent('pause')]);
});

test('PresenterWindow_WhenTheConnectionIsDown_ShouldTurnTheButtonsOffAndKeepCounting', async ({
  mount,
  page,
}) => {
  const window = await openPresenterWindow(page, { view: timerView(), holdJoin: true });
  await mount(<AppRoutes />, presenterWindowRoute);
  await expect.poll(() => window.hub.presentationJoins.length).toBe(1);
  window.hub.releasePresentationJoins();
  await expect(page.getByTestId('presenter-now')).toBeVisible();
  window.hub.pushState({ ...window.state, seq: undefined, countdown: runningWith(LEFT) });
  await expect(page.getByTestId(IDS.time)).toHaveText(/^18:4\d$/);
  window.hub.drop();
  await expect(page.getByTestId('presenter-reconnecting')).toBeVisible();
  for (const id of [IDS.pause, IDS.subtract, IDS.add, IDS.reset])
    await expect(page.getByTestId(id)).toBeDisabled();
  const before = await page.getByTestId(IDS.time).textContent();
  await expect(page.getByTestId(IDS.time)).not.toHaveText(before!);
  await page.getByTestId(IDS.pause).click({ force: true });
  await page.keyboard.press('c');
  expect(window.hub.countdowns).toEqual([]);
  await expect(page.getByTestId(IDS.panel).getByRole('alert')).toHaveCount(0);
});

test('PresenterWindow_WhenStartBecomesPause_ShouldKeepFocusInItsPlace', async ({ mount, page }) => {
  const { hub, push } = await open(mount, page);
  hub.setCountdownReply(runningWith(LEFT));
  await page.getByTestId(IDS.start).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.pause)).toBeFocused();
  // A phone pauses it.
  push({ countdown: pausedWith(LEFT) });
  await expect(page.getByTestId(IDS.start)).toHaveText('Resume');
  await expect(page.getByTestId(IDS.start)).toBeFocused();
});

test('PresenterWindow_WhenAFocusedButtonGoes_ShouldFocusTheFirstButtonLeft', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page, { countdown: runningWith(LEFT) });
  hub.setCountdownReply(readyWith(26 * MIN));
  await page.getByTestId(IDS.reset).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.start)).toBeFocused();
  // The same at zero, where Pause goes, and after Clear.
  push({ countdown: runningWith(LEFT) });
  await page.getByTestId(IDS.pause).focus();
  push({ countdown: runningWith(0) });
  await expect(page.getByTestId(IDS.add)).toBeFocused();
  hub.setCountdownReply(null);
  await page.getByTestId(IDS.clear).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.start)).toBeFocused();
});

test('PresenterWindow_WhenClearTakesThePanel_ShouldGiveFocusBackToTheWindow', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page, { countdown: runningWith(0) });
  push({ slide: 7, countdown: runningWith(0) });
  hub.setCountdownReply(null);
  await page.getByTestId(IDS.clear).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(page.getByTestId('presenter-page')).toBeFocused();
});

test('PresenterWindow_WhenTimeRunsOutUnderThePointer_ShouldSendNothing', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, { countdown: runningWith(1500) });
  await page.getByTestId(IDS.pause).hover();
  await page.mouse.down();
  await expect(page.getByTestId(IDS.chip)).toHaveText('Time’s up');
  await page.mouse.up();
  await page.keyboard.press('b');
  await expect.poll(() => hub.updates.length).toBe(1);
  expect(hub.countdowns).toEqual([]);
});

test('PresenterWindow_WhenAPollAndTheQuestionsAreOpen_ShouldPutTheCountdownBetweenThem', async ({
  mount,
  page,
}) => {
  const { push } = await open(mount, page, { countdown: runningWith(LEFT) });
  await stubQaControlApi(page, deckView().id);
  push({ slide: 9, countdown: runningWith(LEFT) });
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.state)).toHaveText('Open');
  await page.keyboard.press('q');
  await expect(page.getByTestId(QA_PANEL_TEST_IDS.panel)).toBeVisible();
  const wanted = [POLL_PANEL_TEST_IDS.panel, IDS.panel, QA_PANEL_TEST_IDS.panel];
  expect(await orderOf(page, wanted)).toEqual(wanted);
});

test('PresenterWindow_WhenTheDeckHasATimer_ShouldGiveTheToolAfterQuestionsAndItsKeyRow', async ({
  mount,
  page,
}) => {
  const { hub, push } = await open(mount, page);
  const tool = page.getByTestId(IDS.tool);
  await expect(tool).toHaveText('CountdownC');
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  const tools = ['presenter-tool-questions', IDS.tool, 'presenter-tool-phone'];
  expect(await orderOf(page, tools)).toEqual(tools);
  hub.setCountdownReply(runningWith(LEFT));
  await tool.click();
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  expect(hub.countdowns).toEqual([sent('start')]);
  // A slide with no panel: grey, says why and does nothing.
  push({ slide: 7 });
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await expect(tool).toHaveAttribute('aria-disabled', 'true');
  await expect(tool).toHaveAttribute('title', 'This slide has no countdown');
  await tool.click({ force: true });
  await page.keyboard.press('c');
  expect(hub.countdowns).toEqual([sent('start')]);
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'countdown' })).toHaveText(
    'CStart or pause the countdown',
  );
});

test('PresenterWindow_WhenTheDeckHasNoTimer_ShouldDrawNoToolNoRowAndNoPanel', async ({
  mount,
  page,
}) => {
  const { hub } = await open(mount, page, { view: deckView() });
  await expect(page.getByTestId('presenter-tool-questions')).toBeVisible();
  await expect(page.getByTestId(IDS.tool)).toHaveCount(0);
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  await page.keyboard.press('c');
  await page.keyboard.press('?');
  await expect(page.getByTestId('keys-help-row').first()).toBeVisible();
  await expect(page.getByTestId('keys-help-row').filter({ hasText: 'countdown' })).toHaveCount(0);
  expect(hub.countdowns).toEqual([]);
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true });

  test('PresenterWindow_WhenOnATablet_ShouldPlaceThePanelAndLeadBackToIt', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(TABLET_SIZES.duoSideways);
    const { push } = await open(mount, page, { longNotes: true, live: true });
    await stubQaControlApi(page, deckView().id);
    push({ countdown: runningWith(LEFT) });
    await expect(page.getByTestId(IDS.panel)).toBeVisible();
    await expect(page.getByTestId(IDS.tool)).toHaveCount(0);
    await expect(page.getByTestId(IDS.keys)).toBeHidden();
    await fontsLoaded(page);
    await page.keyboard.press('q');
    const back = page.getByTestId('presenter-panel-open');
    await expect(back).toHaveText('Countdown running ↑');
    await back.focus();
    await page.keyboard.press('Enter');
    await expect(back).toHaveCount(0);
    await expect(page.getByTestId(IDS.panel)).toBeFocused();
    await expect(page.getByTestId(IDS.heading)).toBeInViewport();
  });

  test('CountdownPanel_WhenTextIsTwiceTheSize_ShouldCutNothing', async ({ mount, page }) => {
    await page.setViewportSize(TABLET_SIZES.duoSideways);
    const label = 'Pairs write the checks!!';
    const long = [
      { number: 5, timer: second },
      { number: 118, timer: slideTimer() },
    ];
    await mount(panel({ ...input(runningWith(LEFT, { label }), LEFT, 5), slides: long }));
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await expect(page.getByTestId(IDS.right)).toHaveText(`${label} · on slide 118`);
    const cut = await page
      .getByTestId(IDS.panel)
      .evaluate((panel) =>
        [panel, ...panel.querySelectorAll<HTMLElement>('*')]
          .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.dataset.testid ?? el.tagName),
      );
    expect(cut).toEqual([]);
    for (const button of await page.getByTestId(IDS.panel).getByRole('button').all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

const shots: [name: string, row: PresenterInput][] = [
  ['ready', input(null, null)],
  ['running', input(runningWith(LEFT), LEFT)],
  ['last', input(runningWith(47_000), 47_000)],
  ['up', input(runningWith(0), 0)],
  ['elsewhere', input(runningWith(LEFT), LEFT, 7)],
  ['waiting', input(runningWith(LEFT), LEFT, 5)],
];

for (const [name, row] of shots) {
  test(`screenshot: CountdownPanel ${name}`, async ({ mount, page }) => {
    const shown = await mount(panel(row));
    await fontsLoaded(page);
    await expect(shown).toHaveScreenshot(`countdown-panel-${name}.png`);
  });
}

test('CountdownPanel_WhenTheBigScreenIsBlocked_ShouldSaySoUntilZero', async ({ mount, page }) => {
  const blocked = { ...runningWith(LEFT), soundBlocked: true };
  const component = await mount(panel(input(blocked, LEFT)));
  await expect(page.getByTestId(IDS.sound)).toHaveText(
    'The big screen can’t play the chime yet. Click on it once.',
  );
  await expect(page.getByTestId(IDS.note)).toHaveCount(0);

  await component.update(panel(input(blocked, 0)));

  await expect(page.getByTestId(IDS.sound)).toHaveCount(0);
  await expect(page.getByTestId(IDS.note)).toHaveText('The room sees “Time’s up”');
});
