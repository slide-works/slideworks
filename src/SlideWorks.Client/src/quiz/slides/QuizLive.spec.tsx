import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { PollControlView } from '../../polls/types';
import { JoinProvider } from '../../slides/JoinContext';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { PollScreenLive } from '../../slides/PollScreenLive';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { guestView } from '../../test-support/fixtures/guestStates';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { presentationState } from '../../test-support/fixtures/presenting';
import { quizControlView, type QuizSample } from '../../test-support/fixtures/quizStates';
import { deckPlayWithPoll } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollControlApi } from '../../test-support/stubPollControlApi';
import { UnliveQuizContext } from './UnliveQuizContext';

test.use({ viewport: { width: 1920, height: 1080 } });

// SLOTS' steps: 0 start, 1 question, 2 board, 3 question, 4 to 7 winners. The quiz is slide 3.
const NUMBER = 3;
const PLANTED = 'Planted Pangolin';

const deck: SlideDeck = {
  title: 'On-call basics',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};
const slide = {
  number: NUMBER,
  layout: 'quiz',
  part: null,
  deepDive: false,
  surface: 'dark',
  slots: SLOTS,
} as RenderableSlide;

// The sample on this slide at a step of SLOTS, with the planted name wherever a view can name someone.
function view(sample: QuizSample, step: number, seq = 1): PollControlView {
  const sent = quizControlView(sample, { slide: NUMBER, seq });
  const row = {
    player: 'p1',
    name: PLANTED,
    points: 900,
    right: 1,
    timeMs: 900,
    place: 1,
    moved: 0,
  };
  return {
    ...sent,
    quiz: {
      ...sent.quiz!,
      step,
      wall: [PLANTED],
      board: { after: 1, rows: [row], climber: row },
      podium: { rows: [row], tiedMore: 0, sharedFirst: 1 },
    },
  };
}

const liveStatus = (join: ReturnType<typeof deckPlayWithPoll>['join']) => ({
  sessionId: 'session-1',
  code: join.code,
  codeLabel: join.codeLabel,
  joinUrl: join.joinUrl,
  hostLabel: join.hostLabel,
  live: true,
  joinedCount: 41,
  joinBar: false,
  readingIn: null,
});

const slides = (steps: number[]) =>
  steps.map((step) => (
    <div key={step} data-testid={`step-${step}`}>
      <SlideRenderer slide={slide} deck={deck} total={5} step={step} />
    </div>
  ));

const onStep = (page: Page, step: number) => page.getByTestId(`step-${step}`);
const tiles = (page: Page, step: number) => onStep(page, step).getByTestId('quiz-tile');

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('gives live data only to the step on screen', async ({ mount, page }) => {
  const mounted = (control: PollControlView, steps: number[]) => (
    <PollScreenFixture control={control}>{slides(steps)}</PollScreenFixture>
  );
  // The quiz is on its start screen: that step alone has the names.
  const start = view('startNamed', 0);
  const component = await mount(mounted(start, [0]));
  await expect(page.getByTestId('quiz-wall-name')).toHaveText([PLANTED]);
  await component.update(mounted(start, [1, 2, 3, 4, 7]));
  await expect(page.getByTestId('layout-quiz')).toHaveCount(5);
  await expect(page.locator('body')).not.toContainText(PLANTED);
  await expect(page.getByTestId('quiz-tile')).toHaveCount(0);

  // Open on question 1: its options show there and not on question 2.
  await component.update(mounted(view('open', 1), [0, 1, 3]));
  await expect(tiles(page, 1)).toHaveCount(3);
  await expect(tiles(page, 3)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(PLANTED);
});

test('shows no options before the opening, nor where the view is a move behind', async ({
  mount,
  page,
}) => {
  const mounted = (control: PollControlView, step: number) => (
    <PollScreenFixture control={control}>{slides([step])}</PollScreenFixture>
  );
  const component = await mount(mounted(view('open', 1), 1));
  await expect(tiles(page, 1)).toHaveCount(3);
  for (const sample of ['waiting', 'ready'] as const) {
    await component.update(mounted(view(sample, 1), 1));
    await expect(onStep(page, 1).getByTestId('quiz-question')).toBeVisible();
    await expect(tiles(page, 1)).toHaveCount(0);
  }
  // The room has moved to question 2 and the view is still question 1's.
  await component.update(mounted(view('shownRight', 1), 3));
  await expect(onStep(page, 3).getByTestId('quiz-question')).toBeVisible();
  await expect(tiles(page, 3)).toHaveCount(0);
});

test('keeps the blocks already named on the way to the next reveal, and names none early', async ({
  mount,
  page,
}) => {
  const rows = ['First Finch', 'Second Seal', 'Third Toad'].map((name, position) => ({
    player: `p${position + 1}`,
    name,
    points: 900 - position,
    right: 1,
    timeMs: 900,
    place: position + 1,
    moved: 0,
  }));
  // The winners' view at `revealed`, on SLOTS' step 4 + revealed.
  const winners = (revealed: number) => {
    const sent = view('winnersDone', 4 + revealed, 1 + revealed);
    const podium = { rows, tiedMore: 0, sharedFirst: 1 };
    return { ...sent, quiz: { ...sent.quiz!, revealed, podium } };
  };
  const mounted = (control: PollControlView, revealed: number) => (
    <PollScreenFixture control={control}>{slides([4 + revealed])}</PollScreenFixture>
  );
  const names = page.getByTestId('quiz-podium-name');
  const component = await mount(mounted(winners(1), 1));
  await expect(names).toHaveText(['Third Toad']);
  // The room has moved on and the view hasn't: what was named stays.
  await component.update(mounted(winners(1), 2));
  await expect(names).toHaveText(['Third Toad']);
  await component.update(mounted(winners(2), 2));
  await expect(names).toHaveText(['Second Seal', 'Third Toad']);
  // A step back hides at once, though the view still has two.
  await component.update(mounted(winners(2), 1));
  await expect(names).toHaveText(['Third Toad']);
  await component.update(mounted(winners(2), 0));
  await expect(names).toHaveCount(0);
  await component.update(mounted(winners(3), 3));
  await expect(names).toHaveText(['Second Seal', 'First Finch', 'Third Toad']);
});

test('draws the options where there is no live data by design', async ({ mount }) => {
  // The presenter's Next preview, and a phone's mirror of an opened question: the deck is live and holds no view.
  const join = { ...deckPlayWithPoll().join, live: true };
  const mounted = (unlive: boolean) => (
    <UnliveQuizContext value={unlive}>
      <JoinProvider deckId="" join={join} owner={false}>
        {slides([1])}
      </JoinProvider>
    </UnliveQuizContext>
  );
  const component = await mount(mounted(false));
  await expect(component.getByTestId('quiz-question')).toBeVisible();
  await expect(component.getByTestId('quiz-tile')).toHaveCount(0);
  await component.update(mounted(true));
  await expect(component.getByTestId('quiz-tile')).toHaveCount(3);
});

test('reads the quiz again when the read after a reconnect fails', async ({ mount, page }) => {
  const playing = deckPlayWithPoll();
  const join = { ...playing.join, live: true };
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', (route) => route.fulfill({ json: liveStatus(join) }));
  const api = await stubPollControlApi(page, playing.id, { polls: [view('open', 1)] });
  await page.clock.install();
  await mount(
    <JoinProvider deckId={playing.id} join={join} owner>
      <PollScreenLive deckId={playing.id} owner>
        {slides([1])}
      </PollScreenLive>
    </JoinProvider>,
  );
  await expect.poll(() => hub.watches.length).toBeGreaterThanOrEqual(2);
  hub.pushState(presentationState({ deckId: playing.id, seq: 900, slide: NUMBER, step: 1 }));
  await expect(tiles(page, 1)).toHaveCount(3);

  let fails = true;
  let failed = 0;
  await page.route(/\/polls\/3$/, async (route) => {
    if (!fails) return route.fallback();
    failed += 1;
    return route.abort('connectionrefused');
  });
  const reads = api.calls.length;
  hub.drop();
  await expect.poll(() => failed).toBeGreaterThan(0);
  await expect(tiles(page, 1)).toHaveCount(0);
  fails = false;
  await page.clock.runFor(2500);
  await expect(tiles(page, 1)).toHaveCount(3);
  expect(api.calls.length).toBeGreaterThan(reads);
});

test('draws no options on a live deck until the quiz is read', async ({ mount, page }) => {
  const join = { ...deckPlayWithPoll().join, live: true };
  const component = await mount(
    <JoinProvider deckId="" join={join} owner={false}>
      {slides([1])}
    </JoinProvider>,
  );
  await expect(onStep(page, 1).getByTestId('quiz-question')).toBeVisible();
  await expect(page.getByTestId('quiz-join')).toBeVisible();
  await expect(tiles(page, 1)).toHaveCount(0);
  await component.update(slides([1])[0]);
  await expect(tiles(page, 1)).toHaveCount(3);
});

test('drops a quiz held from before a lost connection', async ({ mount, page }) => {
  const playing = deckPlayWithPoll();
  const join = { ...playing.join, live: true };
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', (route) => route.fulfill({ json: liveStatus(join) }));
  const api = await stubPollControlApi(page, playing.id, { polls: [view('open', 1)] });
  await mount(
    <JoinProvider deckId={playing.id} join={join} owner>
      <PollScreenLive deckId={playing.id} owner>
        {slides([1])}
      </PollScreenLive>
    </JoinProvider>,
  );
  await expect.poll(() => hub.watches.length).toBeGreaterThanOrEqual(2);
  hub.pushState(presentationState({ deckId: playing.id, seq: 900, slide: NUMBER, step: 1 }));
  await expect(tiles(page, 1)).toHaveCount(3);

  // The read after the reconnect is held back: the slide must not keep what it had.
  const held = api.hold('read');
  const reads = api.calls.length;
  hub.drop();
  await expect.poll(() => api.calls.length).toBeGreaterThan(reads);
  await expect(tiles(page, 1)).toHaveCount(0);
  held.release();
  await expect(tiles(page, 1)).toHaveCount(3);
});
