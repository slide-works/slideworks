import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PresenterSlide } from '../../api/types';
import { PollControlLive } from '../../polls/presenter/PollControlLive';
import { PollPanel } from '../../polls/presenter/PollPanel';
import { PollStrip } from '../../polls/presenter/PollStrip';
import { POLL_PANEL_TEST_IDS, POLL_STRIP_TEST_IDS } from '../../polls/testIds';
import type { PollControlView } from '../../polls/types';
import { guestView } from '../../test-support/fixtures/guestStates';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { pollControlView } from '../../test-support/fixtures/pollStates';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../../test-support/stubPollControlApi';
import { stubQuizApi } from '../../test-support/stubQuizApi';
import { QuizShowProvider } from './QuizShow';
import {
  QUIZ_CONFIRM_TEST_IDS as CONFIRM,
  QUIZ_PANEL_TEST_IDS as PANEL,
  QUIZ_STRIP_TEST_IDS as STRIP,
} from './testIds';

// The panel and the strip under the real control provider. Slide 2 is a poll and slide 4 the quiz, whose steps are
// 0 start, 1 question, 2 board, 3 question, 4 to 7 winners.
const DECK = 'deck-1';
const QUIZ = 4;

const SLIDES = [1, 2, 3, 4].map(
  (number) =>
    (number === QUIZ
      ? { number, layout: 'quiz', slots: SLOTS }
      : { number, layout: 'poll', slots: {} }) as PresenterSlide,
);

function quiz(sample: QuizSample, step: number, seq = 100): PollControlView {
  const sent = quizControlView(sample, { slide: QUIZ, seq });
  return { ...sent, quiz: { ...sent.quiz!, step, of: 2 } };
}

const poll = pollControlView('draft', { slide: 2, seq: 1 });

function presenter(
  slide: number,
  on: 'panel' | 'strip' = 'panel',
  toStep: (step: number) => void = () => undefined,
  // The presentation's step.
  step = 1,
) {
  return (
    <PollControlLive deckId={DECK} slide={slide}>
      <QuizShowProvider slides={SLIDES} slide={slide} step={step} toStep={toStep}>
        {on === 'panel' ? <PollPanel deckId={DECK} /> : <PollStrip deckId={DECK} />}
      </QuizShowProvider>
    </PollControlLive>
  );
}

async function stubs(page: Page, view: PollControlView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const polls = await stubPollControlApi(page, DECK, { polls: [poll, view] });
  const api = await stubQuizApi(page, { deckId: DECK, slide: QUIZ, control: view });
  return { hub, polls, api };
}

// Past the guard that follows a press and a move of the quiz.
const settle = (page: Page) => page.clock.runFor(600);

// Stops the page's clock, so what the guard refuses is refused however slow the machine is. The clock is installed at 0, so this is ahead of it.
const freeze = (page: Page) => page.clock.pauseAt(10_000);

const body = (view: PollControlView) => ({ run: view.quiz!.run, question: view.quiz!.question });

test('switches the panel and the remote to the quiz and back', async ({ mount, page }) => {
  const open = quiz('open', 1);
  const { polls, api } = await stubs(page, open);
  const component = await mount(presenter(2));
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toBeVisible();
  await expect(page.getByTestId(PANEL.panel)).toHaveCount(0);

  await component.update(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toHaveCount(0);
  // P is the quiz's, not the poll's.
  await page.keyboard.press('p');
  await expect.poll(() => api.calls).toEqual([{ call: 'close', body: body(open) }]);

  await component.update(presenter(2));
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.open)).toBeVisible();
  await expect(page.getByTestId(PANEL.panel)).toHaveCount(0);

  await component.update(presenter(2, 'strip'));
  await page.getByTestId(POLL_STRIP_TEST_IDS.fold).click();
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.open)).toBeVisible();
  await component.update(presenter(QUIZ, 'strip'));
  await page.getByTestId(STRIP.fold).click();
  await expect(page.getByTestId(STRIP.close)).toBeVisible();
  await expect(page.getByTestId(STRIP.time)).toBeVisible();
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.strip)).toHaveCount(0);
  await component.update(presenter(2, 'strip'));
  await page.getByTestId(POLL_STRIP_TEST_IDS.fold).click();
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.open)).toBeVisible();
  await expect(page.getByTestId(STRIP.strip)).toHaveCount(0);
  expect(polls.calls.filter((call) => call.call !== 'read')).toEqual([]);
});

test('sends one request at a time, and reads a view pushed to it', async ({ mount, page }) => {
  const open = quiz('open', 1);
  const { hub, api } = await stubs(page, open);
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/quiz\/4\/time$/, async (route) => {
    await released;
    await route.fallback();
  });
  await page.clock.install();
  await mount(presenter(QUIZ));
  await page.getByTestId(PANEL.time).click();
  await expect(page.getByTestId(PANEL.time)).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(PANEL.close)).toHaveAttribute('aria-disabled', 'true');
  // Past the guard, so it is the request on its way that refuses these.
  await settle(page);
  await page.getByTestId(PANEL.close).click({ force: true });
  await page.keyboard.press('p');
  release();
  await expect(page.getByTestId(PANEL.time)).not.toHaveAttribute('aria-busy', 'true');
  expect(api.calls.map((call) => call.call)).toEqual(['time']);

  pushPollControl(hub, quiz('closedAnswered', 1, 200));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Closed');
  await settle(page);
  await page.keyboard.press('a');
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['time', 'answer']);
});

test('asks before a replay and before playing again, then goes to the start', async ({
  mount,
  page,
}) => {
  const closed = quiz('closedAnswered', 1);
  const { hub, api } = await stubs(page, closed);
  const moves: number[] = [];
  await page.clock.install();
  await mount(presenter(QUIZ, 'panel', (step) => moves.push(step)));

  await page.getByTestId(PANEL.replay).click();
  await page.getByTestId(CONFIRM.no).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  await settle(page);
  await page.getByTestId(PANEL.replay).click();
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => api.calls).toEqual([{ call: 'replay', body: body(closed) }]);

  const done = quiz('winnersDone', 7, 200);
  api.setControl(done);
  pushPollControl(hub, done);
  await expect(page.getByTestId(PANEL.again)).toBeVisible();
  await settle(page);
  await page.getByTestId(PANEL.again).click();
  expect(api.calls).toHaveLength(1);
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => moves).toEqual([0]);
  expect(api.calls[1]).toEqual({ call: 'again', body: { run: done.quiz!.run } });
});

test('moves to a numbered step, so a second press goes no further', async ({ mount, page }) => {
  await stubs(page, quiz('shownRight', 1));
  const moves: number[] = [];
  const toStep = (step: number) => moves.push(step);
  await page.clock.install();
  const component = await mount(presenter(QUIZ, 'panel', toStep));
  await page.getByTestId(PANEL.next).click();
  await settle(page);
  await page.getByTestId(PANEL.next).click();
  await expect.poll(() => moves).toEqual([2, 2]);

  // The presentation has moved and the view hasn't: Next does nothing, so it goes back over no move.
  await component.update(presenter(QUIZ, 'panel', toStep, 3));
  await settle(page);
  await page.getByTestId(PANEL.next).click();
  await settle(page);
  expect(moves).toEqual([2, 2]);
});

test('takes a 404 after close as closed, and words any other refusal', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('open', 1));
  await page.clock.install();
  await mount(presenter(QUIZ));
  api.refuse('time', 'wrong_phase');
  await page.getByTestId(PANEL.time).click();
  // Another device was faster: nothing to say, and the quiz is read again.
  await expect(page.getByTestId(PANEL.time)).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);

  api.refuse('time', 'not_live');
  await settle(page);
  await page.getByTestId(PANEL.time).click();
  await expect(page.getByTestId(PANEL.error)).toHaveText('Go live to run the quiz.');

  api.drop('close');
  await settle(page);
  await page.getByTestId(PANEL.close).click();
  await expect(page.getByTestId(PANEL.error)).toHaveText(
    "Couldn't close the question. Check your connection and try again.",
  );
  await expect(page.getByTestId(PANEL.close)).toHaveText('Close question');
  await expect(page.getByTestId(PANEL.close)).not.toHaveAttribute('aria-busy', 'true');

  api.refuse('close', 'not_a_quiz');
  await settle(page);
  await page.getByTestId(PANEL.close).click();
  await expect
    .poll(() => api.calls.map((call) => call.call))
    .toEqual(['time', 'time', 'close', 'close']);
  await expect(page.getByTestId(PANEL.close)).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
});

// Holds a route's requests until released, then answers each with `answer` (by default the stub behind it).
async function hold(page: Page, url: RegExp, answer?: { status?: number; json: unknown }) {
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  const held = { requests: 0, answered: 0, release: () => release() };
  await page.route(url, async (route) => {
    held.requests++;
    await released;
    await (answer === undefined ? route.fallback() : route.fulfill(answer));
    held.answered++;
  });
  return held;
}

test('gives up a call with no answer after 10 s, and a late answer changes nothing', async ({
  mount,
  page,
}) => {
  const { api } = await stubs(page, quiz('open', 1));
  const close = await hold(page, /\/quiz\/4\/close$/, {
    json: quiz('closedAnswered', 1, 900),
  });
  let reads = 0;
  await page.route(/\/polls\/4$/, (route) => {
    reads++;
    return route.fallback();
  });
  await page.clock.install({ time: 0 });
  await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.close)).toBeVisible();
  await freeze(page);
  const before = reads;
  await page.getByTestId(PANEL.close).click();
  await expect(page.getByTestId(PANEL.close)).toHaveText('Closing…');

  await page.clock.runFor(9_000);
  await expect(page.getByTestId(PANEL.close)).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
  await page.clock.runFor(1_100);
  await expect(page.getByTestId(PANEL.error)).toHaveText(
    "Couldn't close the question. Check your connection and try again.",
  );
  await expect(page.getByTestId(PANEL.close)).toHaveText('Close question');
  await expect(page.getByTestId(PANEL.close)).not.toHaveAttribute('aria-busy', 'true');
  await expect.poll(() => reads).toBeGreaterThan(before);

  close.release();
  await expect.poll(() => close.answered).toBe(1);
  await page.getByTestId(PANEL.time).click();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['time']);
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
});

test('holds nothing off for a read with no answer', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('open', 1));
  await page.clock.install({ time: 0 });
  await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.close)).toBeVisible();
  await freeze(page);
  const read = await hold(page, /\/polls\/4$/);
  api.drop('close');
  await page.getByTestId(PANEL.close).click();
  await expect.poll(() => read.requests).toBe(1);
  await expect(page.getByTestId(PANEL.time)).toHaveAttribute('aria-disabled', 'true');

  await page.clock.runFor(10_100);
  await expect(page.getByTestId(PANEL.time)).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId(PANEL.time).click();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['close', 'time']);
});

test('lets go of a call the quiz has moved on from, without a word', async ({ mount, page }) => {
  const { hub, api } = await stubs(page, quiz('open', 1));
  const close = await hold(page, /\/quiz\/4\/close$/, {
    status: 500,
    json: { error: 'boom' },
  });
  const closed = quiz('closedAnswered', 1, 200);
  await page.clock.install({ time: 0 });
  await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.close)).toBeVisible();
  await freeze(page);
  await page.getByTestId(PANEL.close).click();
  await expect.poll(() => close.requests).toBe(1);

  api.setControl(closed);
  pushPollControl(hub, closed);
  await expect(page.getByTestId(PANEL.answer)).toBeVisible();
  // Past the guard the move set, so only the call that was let go of could still hold the button.
  await settle(page);
  await expect(page.getByTestId(PANEL.answer)).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId(PANEL.answer).click();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['answer']);

  close.release();
  await expect.poll(() => close.answered).toBe(1);
  await page.clock.runFor(10_100);
  await expect(page.getByTestId(PANEL.state)).toHaveText('Closed');
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
});

test('goes to the start when the new run arrives before the answer to playing again', async ({
  mount,
  page,
}) => {
  const done = quiz('winnersDone', 7);
  const { hub } = await stubs(page, done);
  const fresh = quiz('startNamed', 0, 200);
  const again = await hold(page, /\/quiz\/4\/again$/, { json: fresh });
  const moves: number[] = [];
  await mount(presenter(QUIZ, 'panel', (step) => moves.push(step), 7));
  await page.getByTestId(PANEL.again).click();
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => again.requests).toBe(1);

  pushPollControl(hub, fresh);
  await expect(page.getByTestId(PANEL.next)).toHaveText('First question');
  again.release();
  await expect.poll(() => moves).toEqual([0]);
});

test('offers nothing on a quiz that has no run, not the poll buttons', async ({ mount, page }) => {
  const idle: PollControlView = { ...quiz('waiting', 1), quiz: undefined, phase: 'draft' };
  const { polls, api } = await stubs(page, idle);
  const component = await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.idle)).toBeVisible();
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toHaveCount(0);
  await page.keyboard.press('p');
  await component.update(presenter(QUIZ, 'strip'));
  await page.getByTestId(STRIP.fold).click();
  await expect(page.getByTestId(STRIP.idle)).toBeVisible();
  // The fold button, and no control.
  await expect(page.getByRole('button')).toHaveCount(1);
  expect(api.calls).toEqual([]);
  expect(polls.calls.filter((call) => call.call !== 'read')).toEqual([]);
});

for (const on of ['panel', 'strip'] as const) {
  const ids = on === 'panel' ? PANEL : STRIP;

  test(`presses one button for a double click, and none as it changes (${on})`, async ({
    mount,
    page,
  }) => {
    const open = quiz('open', 1);
    const closed = quiz('closedAnswered', 1, 200);
    const { hub, api } = await stubs(page, open);
    api.setControl(closed);
    await page.clock.install({ time: 0 });
    await mount(presenter(QUIZ, on));
    if (on === 'strip') await page.getByTestId(STRIP.fold).click();
    await expect(page.getByTestId(ids.close)).toBeVisible();
    await freeze(page);

    // The first click closes; the answer's button takes its place under the second.
    await page.getByTestId(ids.close).click();
    pushPollControl(hub, closed);
    await expect(page.getByTestId(ids.answer)).toBeVisible();
    await page.getByTestId(ids.answer).click({ force: true });
    expect(api.calls.map((call) => call.call)).toEqual(['close']);

    // A double click's second click does nothing however late it comes.
    await settle(page);
    await page.getByTestId(ids.answer).dispatchEvent('click', { detail: 2 });
    expect(api.calls.map((call) => call.call)).toEqual(['close']);
    await page.getByTestId(ids.answer).click();
    await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['close', 'answer']);
  });
}

test('holds P off after a press and as the quiz moves by itself', async ({ mount, page }) => {
  const waiting = quiz('waiting', 1);
  const ready = quiz('ready', 1, 200);
  const { hub, api } = await stubs(page, waiting);
  api.setControl(ready);
  await page.clock.install({ time: 0 });
  await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.start)).toBeVisible();
  await freeze(page);

  await page.keyboard.press('p');
  await expect(page.getByTestId(PANEL.state)).toHaveText('Get ready');
  await page.keyboard.press('p');
  await settle(page);
  expect(api.calls.map((call) => call.call)).toEqual(['start']);

  // The question opens by itself: a P meant to start its clock must not close it.
  pushPollControl(hub, quiz('open', 1, 300));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
  await page.keyboard.press('p');
  expect(api.calls.map((call) => call.call)).toEqual(['start']);
  // An opening nobody pressed is held off for 1 s.
  await page.clock.runFor(1100);
  await page.keyboard.press('p');
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['start', 'close']);
});

test('keeps focus in the remote when the button that had it goes', async ({ mount, page }) => {
  const { hub } = await stubs(page, quiz('open', 1));
  await mount(presenter(QUIZ, 'strip'));
  await page.getByTestId(STRIP.fold).click();
  await page.getByTestId(STRIP.close).focus();
  pushPollControl(hub, quiz('closedAnswered', 1, 200));
  await expect(page.getByTestId(STRIP.close)).toHaveCount(0);
  await expect(page.getByTestId(STRIP.strip)).toBeFocused();
});
