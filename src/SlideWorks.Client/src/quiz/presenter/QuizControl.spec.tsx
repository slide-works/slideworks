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
) {
  return (
    <PollControlLive deckId={DECK} slide={slide}>
      <QuizShowProvider slides={SLIDES} slide={slide} toStep={toStep}>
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
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.open)).toBeVisible();
  await component.update(presenter(QUIZ, 'strip'));
  await expect(page.getByTestId(STRIP.close)).toBeVisible();
  await expect(page.getByTestId(STRIP.time)).toBeVisible();
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.strip)).toHaveCount(0);
  await component.update(presenter(2, 'strip'));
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
  await mount(presenter(QUIZ));
  await page.getByTestId(PANEL.time).click();
  await expect(page.getByTestId(PANEL.time)).toHaveAttribute('aria-busy', 'true');
  await page.getByTestId(PANEL.close).click();
  await page.keyboard.press('p');
  release();
  await expect(page.getByTestId(PANEL.time)).not.toHaveAttribute('aria-busy', 'true');
  expect(api.calls.map((call) => call.call)).toEqual(['time']);

  pushPollControl(hub, quiz('closedAnswered', 1, 200));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Closed');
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
  await mount(presenter(QUIZ, 'panel', (step) => moves.push(step)));

  await page.getByTestId(PANEL.replay).click();
  await page.getByTestId(CONFIRM.no).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  await page.getByTestId(PANEL.replay).click();
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => api.calls).toEqual([{ call: 'replay', body: body(closed) }]);

  const done = quiz('winnersDone', 7, 200);
  api.setControl(done);
  pushPollControl(hub, done);
  await page.getByTestId(PANEL.again).click();
  expect(api.calls).toHaveLength(1);
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => moves).toEqual([0]);
  expect(api.calls[1]).toEqual({ call: 'again', body: { run: done.quiz!.run } });
});

test('moves to a numbered step, so a second press goes no further', async ({ mount, page }) => {
  await stubs(page, quiz('shownRight', 1));
  const moves: number[] = [];
  await mount(presenter(QUIZ, 'panel', (step) => moves.push(step)));
  await page.getByTestId(PANEL.next).click();
  await page.getByTestId(PANEL.next).click();
  await expect.poll(() => moves).toEqual([2, 2]);
});

test('takes a 404 after close as closed, and words any other refusal', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('open', 1));
  await mount(presenter(QUIZ));
  api.refuse('time', 'wrong_phase');
  await page.getByTestId(PANEL.time).click();
  await expect(page.getByTestId(PANEL.error)).toHaveText('The quiz has moved on. Try again.');

  api.refuse('close', 'not_a_quiz');
  await page.getByTestId(PANEL.close).click();
  await expect.poll(() => api.calls.map((call) => call.call)).toEqual(['time', 'close']);
  await expect(page.getByTestId(PANEL.close)).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
});

test('offers nothing on a quiz that has no run, not the poll buttons', async ({ mount, page }) => {
  const idle: PollControlView = { ...quiz('waiting', 1), quiz: undefined, phase: 'draft' };
  const { polls, api } = await stubs(page, idle);
  const component = await mount(presenter(QUIZ));
  await expect(page.getByTestId(PANEL.idle)).toBeVisible();
  await expect(page.getByTestId(POLL_PANEL_TEST_IDS.panel)).toHaveCount(0);
  await page.keyboard.press('p');
  await component.update(presenter(QUIZ, 'strip'));
  await expect(page.getByTestId(STRIP.idle)).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
  expect(api.calls).toEqual([]);
  expect(polls.calls.filter((call) => call.call !== 'read')).toEqual([]);
});
