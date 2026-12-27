import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PresenterSlide } from '../../../api/types';
import { PollControlLive } from '../../../polls/presenter/PollControlLive';
import { PollPanel } from '../../../polls/presenter/PollPanel';
import type { PollControlView } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { SLOTS } from '../../../test-support/fixtures/layoutSlots/quiz';
import { quizControlView, type QuizSample } from '../../../test-support/fixtures/quizStates';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../../../test-support/stubPollControlApi';
import { stubQuizApi } from '../../../test-support/stubQuizApi';
import { PRESENTER_CLOCK_TEST_IDS as CLOCK } from '../../../time/testIds';
import { QuizShowProvider } from '../QuizShow';
import { QUIZ_CONFIRM_TEST_IDS as CONFIRM, QUIZ_PANEL_TEST_IDS as PANEL } from '../testIds';
import {
  QUIZ_PANEL_STAGE_TEST_IDS as IDS,
  quizPanelCorrectTestId,
  quizPanelCountTestId,
  quizPanelRowTestId,
} from './testIds';

// The panel on a question, under the real control provider. Slide 4 is the quiz, and step 1 its first question.
const DECK = 'deck-1';
const QUIZ = 4;

const SLIDES = [1, 2, 3, 4].map(
  (number) =>
    (number === QUIZ
      ? { number, layout: 'quiz', slots: SLOTS }
      : { number, layout: 'title', slots: {} }) as PresenterSlide,
);

function quiz(sample: QuizSample, seq = 100): PollControlView {
  const sent = quizControlView(sample, { slide: QUIZ, seq });
  return { ...sent, quiz: { ...sent.quiz!, step: 1, of: 2 } };
}

function presenter(toStep: (step: number) => void = () => undefined) {
  return (
    <div style={{ width: 380, background: '#0b1220', color: '#f1f5f9', padding: 12 }}>
      <PollControlLive deckId={DECK} slide={QUIZ}>
        <QuizShowProvider slides={SLIDES} slide={QUIZ} step={1} toStep={toStep}>
          <PollPanel deckId={DECK} />
        </QuizShowProvider>
      </PollControlLive>
    </div>
  );
}

async function stubs(page: Page, view: PollControlView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollControlApi(page, DECK, { polls: [view] });
  const api = await stubQuizApi(page, { deckId: DECK, slide: QUIZ, control: view });
  return { hub, api };
}

// Past the guard that follows a press and a move of the quiz.
const settle = (page: Page) => page.clock.runFor(600);

const calls = (api: Awaited<ReturnType<typeof stubs>>['api']) => api.calls.map((call) => call.call);

const row = async (page: Page, counts: number[]) => {
  for (const [position, count] of counts.entries())
    await expect(page.getByTestId(quizPanelCountTestId(position))).toHaveText(String(count));
};

test('runs a question from get ready to its answer', async ({ mount, page }) => {
  const { hub, api } = await stubs(page, quiz('ready'));
  const moves: number[] = [];
  await page.clock.install();
  await mount(presenter((step) => moves.push(step)));

  await expect(page.getByTestId(PANEL.state)).toHaveText('Get ready');
  await expect(page.getByTestId(IDS.question)).toHaveText(quiz('ready').question);
  await expect(page.getByTestId(PANEL.start)).toHaveText('Start the clock now');
  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  await expect(page.getByTestId(IDS.playing)).toHaveText('of 38 playing');
  // Nothing to count before the answers are out.
  await expect(page.getByTestId(quizPanelRowTestId(0))).toHaveCount(0);

  pushPollControl(hub, quiz('open', 200));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
  await expect(page.getByTestId(IDS.answered)).toHaveText('15 answers');
  await expect(page.getByTestId(quizPanelRowTestId(1))).toContainText('B · Roll it back');
  await row(page, [0, 8, 7, 0]);
  await expect(page.getByTestId(quizPanelCorrectTestId(1))).toHaveText('(correct)');
  await expect(page.getByText('(correct)')).toHaveCount(1);
  await expect(page.getByTestId(IDS.note)).toHaveText(
    'Only you see these counts and the correct answer.',
  );

  api.setControl(quiz('open', 200));
  // It opened by itself, which holds the buttons off for 1 s.
  await page.clock.runFor(1100);
  await page.getByTestId(PANEL.close).click();
  await expect.poll(() => calls(api)).toEqual(['close']);
  pushPollControl(hub, quiz('closedAnswered', 300));
  api.setControl(quiz('closedAnswered', 300));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Closed');
  await row(page, [0, 31, 7, 0]);

  await settle(page);
  await page.getByTestId(PANEL.answer).click();
  await expect.poll(() => calls(api)).toEqual(['close', 'answer']);
  pushPollControl(hub, quiz('shownRight', 400));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Answer shown');
  await expect(page.getByTestId(IDS.note)).toHaveText(
    'The room sees the answer. Phones show points and places.',
  );
  await settle(page);
  await page.getByTestId(PANEL.next).click();
  await expect.poll(() => moves).toEqual([2]);
});

test('starts the clock early', async ({ mount, page }) => {
  const { hub, api } = await stubs(page, quiz('ready'));
  api.setControl(quiz('ready'));
  await page.clock.install();
  await mount(presenter());
  await page.getByTestId(PANEL.start).click();
  await expect
    .poll(() => api.calls)
    .toEqual([{ call: 'start', body: { run: quiz('ready').quiz!.run, question: 1 } }]);
  pushPollControl(hub, quiz('open', 200));
  await expect(page.getByTestId(PANEL.state)).toHaveText('Open');
  await expect(page.getByTestId(CLOCK.left)).toBeVisible();
});

test('adds ten seconds', async ({ mount, page }) => {
  const open = quiz('open');
  const { api } = await stubs(page, open);
  const longer = quiz('open', 200);
  api.setControl({
    ...longer,
    clock: { ...longer.clock!, closesAt: longer.clock!.closesAt + 10_000 },
  });
  await page.clock.install({ time: 0 });
  await mount(presenter());
  await page.clock.pauseAt(10_000);
  await expect(page.getByTestId(CLOCK.left)).toBeVisible();
  const left = async () => parseInt(await page.getByTestId(CLOCK.left).innerText(), 10);
  const before = await left();

  await page.getByTestId(PANEL.time).click();

  await expect.poll(left).toBeGreaterThan(before);
  expect(api.calls).toEqual([
    { call: 'time', body: { run: open.quiz!.run, question: 1, seconds: 10 } },
  ]);
});

test('says it is closing while the close is on its way, and sends it once', async ({
  mount,
  page,
}) => {
  const { api } = await stubs(page, quiz('open'));
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/quiz\/4\/close$/, async (route) => {
    await released;
    await route.fallback();
  });
  await page.clock.install();
  await mount(presenter());
  await page.getByTestId(PANEL.close).click();
  await expect(page.getByTestId(PANEL.close)).toHaveText('Closing…');
  await expect(page.getByTestId(PANEL.close)).toBeFocused();
  await settle(page);
  await page.getByTestId(PANEL.close).click({ force: true });
  await page.keyboard.press('p');
  release();
  await expect(page.getByTestId(PANEL.close)).toHaveText('Close question');
  expect(calls(api)).toEqual(['close']);
});

test('says nothing when another device was faster, and shows the new state', async ({
  mount,
  page,
}) => {
  const { api } = await stubs(page, quiz('open'));
  await page.clock.install();
  await mount(presenter());
  await expect(page.getByTestId(PANEL.close)).toBeVisible();
  // The other device closed it: the read after the refusal finds it closed.
  await page.route(/\/polls\/4$/, (route) => route.fulfill({ json: quiz('closedAnswered', 200) }));
  api.refuse('close', 'wrong_phase');

  await page.getByTestId(PANEL.close).click();

  await expect(page.getByTestId(PANEL.state)).toHaveText('Closed');
  expect(calls(api)).toEqual(['close']);
  await expect(page.getByTestId(PANEL.error)).toHaveCount(0);
});

test('asks before it runs a question again', async ({ mount, page }) => {
  const { api } = await stubs(page, quiz('closedAnswered'));
  await page.clock.install();
  await mount(presenter());

  await page.getByTestId(PANEL.replay).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toContainText(
    'Run this question again? The answers to it are replaced.',
  );
  await page.getByTestId(CONFIRM.no).click();
  await expect(page.getByTestId(CONFIRM.dialog)).toHaveCount(0);
  expect(api.calls).toEqual([]);

  await settle(page);
  await page.getByTestId(PANEL.replay).click();
  await page.getByTestId(CONFIRM.yes).click();
  await expect.poll(() => calls(api)).toEqual(['replay']);
});

test('works from the keyboard', async ({ mount, page }) => {
  const { hub, api } = await stubs(page, quiz('waiting'));
  await page.clock.install();
  await mount(presenter());
  const panel = page.getByTestId(PANEL.panel);
  await expect(page.getByTestId(PANEL.keys)).toHaveText('P starts the question · → moves on');

  api.setControl(quiz('waiting'));
  await page.getByTestId(PANEL.start).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => calls(api)).toEqual(['start']);
  pushPollControl(hub, quiz('ready', 200));
  api.setControl(quiz('ready', 200));
  // The button went, and focus stayed in the panel.
  await expect(panel).toBeFocused();
  await expect(page.getByTestId(PANEL.keys)).toHaveText('P starts the clock · → moves on');

  await settle(page);
  await page.keyboard.press('p');
  await expect.poll(() => calls(api)).toEqual(['start', 'start']);
  pushPollControl(hub, quiz('open', 300));
  api.setControl(quiz('open', 300));
  await expect(page.getByTestId(PANEL.keys)).toHaveText('P closes the question · → moves on');

  await settle(page);
  await page.keyboard.press('p');
  await expect.poll(() => calls(api)).toEqual(['start', 'start', 'close']);
  pushPollControl(hub, quiz('closedAnswered', 400));
  api.setControl(quiz('closedAnswered', 400));
  await expect(page.getByTestId(PANEL.keys)).toHaveText('A shows the answer · → moves on');

  await settle(page);
  await page.keyboard.press('a');
  await expect.poll(() => calls(api)).toEqual(['start', 'start', 'close', 'answer']);
  await page.keyboard.press('Tab');
  await expect(page.getByTestId(PANEL.answer)).toBeFocused();
});

test('words a true or false question in English and keeps a long answer whole', async ({
  mount,
  page,
}) => {
  const long = 'Roll the release back and then write down what you saw first';
  const { hub } = await stubs(page, quiz('closedTrueFalse'));
  await mount(presenter());
  await expect(page.getByTestId(quizPanelRowTestId(0))).toContainText('A · True');
  await expect(page.getByTestId(quizPanelRowTestId(1))).toContainText('B · False');

  const open = quiz('open', 200);
  pushPollControl(hub, {
    ...open,
    answered: 0,
    options: [long, 'Wait'],
    counts: [0, 0],
  });
  expect(long).toHaveLength(60);
  await expect(page.getByTestId(quizPanelRowTestId(0))).toContainText(long);
  await expect(page.getByTestId(IDS.answered)).toHaveText('0 answers');
  await row(page, [0, 0]);
  const panel = page.getByTestId(PANEL.panel);
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

for (const [name, sample] of [
  ['waiting', 'waiting'],
  ['get ready', 'ready'],
  ['open', 'open'],
  ['closed', 'closedAnswered'],
  ['shown', 'shownRight'],
] as const) {
  test(`screenshot: the panel on a question, ${name}`, async ({ mount, page }) => {
    await stubs(page, quiz(sample));
    await page.clock.install({ time: 0 });
    const component = await mount(presenter());
    await page.clock.pauseAt(10_000);
    await expect(page.getByTestId(IDS.question)).toBeVisible();
    await expect(component).toHaveScreenshot(`quiz-panel-${sample}.png`);
  });
}
