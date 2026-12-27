import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { QuizSlots, SlideDeck } from '../../slides/slots';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { stubApi } from '../../test-support/stubApi';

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
  await mount(<SlideRenderer slide={quiz(SLOTS, 'light')} deck={deck} total={5} step={0} />);
  await expect(frame(page)).toHaveAttribute('data-surface', 'dark');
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
  ];
  const layout = page.getByTestId('layout-quiz');
  const headline = page.getByTestId('quiz-headline');
  const component = await mount(slideOf(titled[0], 1));
  for (const slots of titled) {
    await component.update(slideOf(slots, 1));
    await expect(headline).toHaveText('Old quiz');
    await expect(layout.locator('.sw-body')).toHaveCount(0);
  }
  // No title either: an empty slide, still in its frame.
  await component.update(slideOf({ headline: 'Another layout' }, 1));
  await expect(layout).toHaveCount(1);
  await expect(headline).toHaveCount(0);
});
