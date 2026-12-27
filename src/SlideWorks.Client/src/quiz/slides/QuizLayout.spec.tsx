import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { QuizSlots, SlideDeck } from '../../slides/slots';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { stubApi } from '../../test-support/stubApi';
import { QuestionStage } from './QuestionStage';
import { StillQuizContext } from './StillQuizContext';

test.use({ viewport: { width: 1920, height: 1080 } });

const deck: SlideDeck = {
  title: 'On-call basics',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

// SLOTS has a pick question with a leaderboard and then a true-false one, so its steps are: 0 start, 1 question,
// 2 board, 3 question, 4 to 7 winners. The server sends 'dark' as a quiz's surface for every step.
function quiz(slots: unknown, surface: 'light' | 'dark' = 'dark'): RenderableSlide {
  return {
    number: 3,
    layout: 'quiz',
    part: null,
    deepDive: false,
    surface,
    slots,
  } as RenderableSlide;
}

function slideOf(slots: unknown, step: number, still = false) {
  return <SlideRenderer slide={quiz(slots)} deck={deck} total={5} step={step} still={still} />;
}

const frame = (page: Page) => page.getByTestId('slide-frame');

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
});

test('draws each step without live data', async ({ mount, page }) => {
  const component = await mount(slideOf(SLOTS, 0));
  const headline = page.getByTestId('quiz-headline');
  const tiles = page.getByTestId('quiz-tile');
  await expect(headline).toHaveText(SLOTS.title);
  await expect(page.getByTestId('quiz-question-count')).toHaveText('2 questions');
  await expect(component).toContainText('Names show here as people choose them');
  await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
  await expect(frame(page)).toHaveAttribute('data-dark', 'false');

  await component.update(slideOf(SLOTS, 1));
  await expect(page.getByTestId('quiz-kicker')).toHaveText('Quiz · Pick one');
  await expect(page.getByTestId('quiz-question')).toHaveText('Who do you page first?');
  await expect(tiles).toHaveText(['AThe primary on call', 'BThe whole team', 'CNobody']);
  await expect(frame(page)).toHaveAttribute('data-surface', 'light');

  await component.update(slideOf(SLOTS, 2));
  await expect(page.getByTestId('quiz-kicker')).toHaveText('Quiz · Leaderboard');
  await expect(headline).toHaveText('After question 1 of 2');
  await expect(page.getByTestId('quiz-board-row')).toHaveText(['1–', '2–', '3–']);
  await expect(frame(page)).toHaveAttribute('data-surface', 'light');

  await component.update(slideOf(SLOTS, 3));
  await expect(page.getByTestId('quiz-kicker')).toHaveText('Quiz · True or false');
  await expect(tiles).toHaveText(['ATrue', 'BFalse']);

  // The last step, as a rehearsal reaches it: the podium with nobody named, not the start screen. A step past the end
  // draws the same.
  for (const step of [4, 7, 99]) {
    await component.update(slideOf(SLOTS, step));
    await expect(headline).toHaveText('And the winners are…');
    await expect(page.getByTestId('quiz-podium-block')).toHaveText(['?2', '?1', '?3']);
    await expect(page.getByRole('img', { name: '1st place, not revealed yet' })).toBeVisible();
    await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
  }
});

test('draws a question light whatever surface the slide came with', async ({ mount, page }) => {
  const slideAt = (surface: 'light' | 'dark', step: number) => (
    <SlideRenderer slide={quiz(SLOTS, surface)} deck={deck} total={5} step={step} />
  );
  const component = await mount(slideAt('dark', 1));
  await expect(page.getByTestId('quiz-question')).toBeVisible();
  await expect(frame(page)).toHaveAttribute('data-surface', 'light');
  // And the other way round: a start screen is dark though the slide came light.
  await component.update(slideAt('light', 0));
  await expect(page.getByTestId('quiz-question-count')).toBeVisible();
  await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
});

test('draws an arriving question without its options', async ({ mount, page }) => {
  const stage = (arriving: boolean) => (
    <QuestionStage
      slots={SLOTS}
      number={1}
      question={SLOTS.questions[0]!}
      live={null}
      arriving={arriving}
    />
  );
  const component = await mount(stage(false));
  await expect(page.getByTestId('quiz-tile')).toHaveCount(3);
  await component.update(stage(true));
  await expect(page.getByTestId('quiz-question')).toHaveText('Who do you page first?');
  await expect(page.getByTestId('quiz-kicker')).toHaveText('Quiz · Pick one');
  await expect(page.getByTestId('quiz-tile')).toHaveCount(0);
});

test('draws what a page provides in place of a still start screen, light', async ({
  mount,
  page,
}) => {
  const provided = (still: boolean) => (
    <StillQuizContext value={<p data-testid="made-up">A made-up board</p>}>
      {slideOf(SLOTS, 0, still)}
    </StillQuizContext>
  );
  const component = await mount(provided(true));
  await expect(page.getByTestId('made-up')).toHaveText('A made-up board');
  await expect(page.getByTestId('quiz-question-count')).toHaveCount(0);
  await expect(frame(page)).toHaveAttribute('data-surface', 'light');
  // Not a still: the start screen, dark, whatever is provided.
  await component.update(provided(false));
  await expect(page.getByTestId('quiz-question-count')).toBeVisible();
  await expect(page.getByTestId('made-up')).toHaveCount(0);
  await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
});

test('draws the slots a phone gets, with the other questions blanked', async ({ mount, page }) => {
  const blanked = {
    title: 'On-call basics',
    questions: [
      { question: '', kind: 'pick', options: [] },
      { question: 'An incident ends when the alert stops.', kind: 'true-false' },
    ],
  };
  await mount(slideOf(blanked, 2));
  await expect(page.getByTestId('quiz-tile')).toHaveText(['ATrue', 'BFalse']);
});

test('draws one question and no leaderboard', async ({ mount, page }) => {
  const one: QuizSlots = { title: 'One', questions: [SLOTS.questions[1]!] };
  const component = await mount(slideOf(one, 0));
  await expect(page.getByTestId('quiz-question-count')).toHaveText('1 question');
  await component.update(slideOf(one, 2));
  await expect(page.getByTestId('quiz-podium-block')).toHaveCount(3);
});

test('draws a true-false question in Japanese', async ({ mount, page }) => {
  await mount(slideOf(SLOTS, 3), { hooksConfig: { lang: 'ja' } });
  await expect(page.getByTestId('quiz-kicker')).toHaveText('クイズ · ○か×か');
  await expect(page.getByTestId('quiz-tile')).toHaveText(['A○（正しい）', 'B×（誤り）']);
});

test('draws the start screen in a still', async ({ mount, page }) => {
  const component = await mount(slideOf(SLOTS, Number.MAX_SAFE_INTEGER, true));
  await expect(page.getByTestId('quiz-headline')).toHaveText(SLOTS.title);
  await expect(page.getByTestId('quiz-question-count')).toBeVisible();
  await expect(page.getByTestId('quiz-podium-block')).toHaveCount(0);
  await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
  await component.update(slideOf(SLOTS, 1, true));
  await expect(page.getByTestId('quiz-question-count')).toBeVisible();
  await expect(page.getByTestId('quiz-tile')).toHaveCount(0);
});

test('survives slots of another layout', async ({ mount, page }) => {
  const titled: unknown[] = [
    { title: 'Old quiz', headline: 'Another layout' },
    { title: 'Old quiz', questions: ['one', 'two'] },
    { title: 'Old quiz', questions: [{ prompt: 'one' }] },
    { title: 'Old quiz', questions: [{ question: 'one', options: [{ text: 'a' }] }] },
    { title: 'Old quiz', questions: 'one' },
    { title: 'Old quiz', questions: [{ question: 'one' }] },
    { title: 'Old quiz', questions: [{ question: 'one', answer: 'two' }] },
  ];
  const layout = page.getByTestId('layout-quiz');
  const headline = page.getByTestId('quiz-headline');
  const component = await mount(slideOf(titled[0], 1));
  for (const slots of titled) {
    await component.update(slideOf(slots, 1));
    await expect(headline).toHaveText('Old quiz');
    await expect(layout.locator('.sw-body')).toHaveCount(0);
  }
  // No text title: an empty slide, still in its frame.
  const untitled: unknown[] = [
    { headline: 'Another layout' },
    { headline: 'Another layout', questions: [{ question: 'one' }] },
    { headline: 'Another layout', questions: [{ question: 'one', options: ['a', 'b'] }] },
    { title: { text: 'x' }, questions: [{ question: 'one' }] },
    { title: { text: 'x' }, questions: [{ question: 'one', options: ['a', 'b'] }] },
  ];
  for (const slots of untitled) {
    await component.update(slideOf(slots, 0));
    await expect(layout).toHaveCount(1);
    await expect(headline).toHaveCount(0);
    await expect(page.getByTestId('quiz-question-count')).toHaveCount(0);
  }
});
