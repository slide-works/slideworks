import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { DeckPrintQuiz, DeckPrintView } from '../../api/types';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/quiz';
import { deckPrint } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const names = [
  'Ploy',
  'WWWWWWWWWWWWWWWWWWWW',
  'สมชาย ใจดีมากที่สุด',
  'ليلى عبد الرحمن',
  'נועה בן דוד',
  'Noor',
  'Aiko',
  'Marcus',
  'Calm Badger',
  'The One From Acct',
];

// Ten rows, the last two sharing a place, and three players more.
const ten: DeckPrintQuiz = {
  slide: 6,
  scoring: 'accuracy',
  rows: names.map((name, index) => ({
    place: Math.min(index + 1, 9),
    name,
    points: 3000 - Math.min(index, 8) * 300,
    timeMs: 9400 + Math.min(index, 8) * 1100,
  })),
  more: 3,
};

// The print fixture's deck with two quiz slides after its five: slide 6 was played, slide 7 wasn't.
function viewOf(quiz: DeckPrintQuiz): DeckPrintView {
  const slide = (number: number) => ({
    number,
    layout: 'quiz' as const,
    part: null,
    deepDive: false,
    surface: 'dark' as const,
    steps: 7,
    slots: SLOTS,
  });
  return {
    ...deckPrint,
    deck: { ...deckPrint.deck, slides: [...deckPrint.deck.slides, slide(6), slide(7)] },
    quizzes: [quiz],
  };
}

async function printed(page: Page, view: DeckPrintView) {
  await page.route(`**/api/images/img_logo0001`, (route) =>
    route.fulfill({
      path: 'src/test-support/fixtures/sample-image.png',
      contentType: 'image/png',
    }),
  );
  await stubApi(page, {
    [`/api/render/${view.deck.id}/session`]: { json: {} },
    [`/api/render/${view.deck.id}/print`]: { json: view },
  });
}

const route = `/print/${deckPrint.deck.id}#token=print-token`;
const slideAt = (page: Page, number: number) =>
  page.locator(`[data-testid="print-slide"][data-slide="${number}"]`);

test('prints the final leaderboard', async ({ mount, page }) => {
  await printed(page, viewOf(ten));
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');

  const played = slideAt(page, 6);
  await expect(played.getByTestId(IDS.kicker)).toHaveText('Quiz · Leaderboard');
  await expect(played.getByTestId(IDS.headline)).toHaveText(SLOTS.title);
  await expect(played.getByTestId(IDS.boardRow)).toHaveCount(10);
  await expect(played.getByTestId(IDS.boardName)).toHaveText(names);
  await expect(played.getByTestId(IDS.boardPlace)).toHaveText([
    ...['1', '2', '3', '4', '5'],
    ...['6', '7', '8', '9', '9'],
  ]);
  // Accuracy adds the time.
  await expect(played.getByTestId(IDS.boardPoints).first()).toHaveText('3,0009.4 s');
  await expect(played).toContainText('and 3 more');
  await expect(played.getByTestId('slide-frame')).toHaveAttribute('data-surface', 'light');
  await expect(played.getByTestId(IDS.questionCount)).toHaveCount(0);

  // A quiz without a result prints its start screen.
  const unplayed = slideAt(page, 7);
  await expect(unplayed.getByTestId(IDS.questionCount)).toHaveText('2 questions');
  await expect(unplayed.getByTestId(IDS.boardRow)).toHaveCount(0);
  await expect(unplayed.getByTestId('slide-frame')).toHaveAttribute('data-surface', 'dark');

  // Every row and the line under them are inside the page, and no name runs over its neighbour.
  const page6 = (await played.boundingBox())!;
  const last = (await played.getByText('and 3 more').boundingBox())!;
  expect(last.y + last.height).toBeLessThanOrEqual(page6.y + page6.height - 40);
  const boxes = await played
    .getByTestId(IDS.boardName)
    .evaluateAll((all) =>
      all.map((name) => ({ width: name.clientWidth, height: name.getBoundingClientRect().height })),
    );
  expect(boxes).toHaveLength(10);
  for (const box of boxes) {
    expect(box.width).toBeLessThanOrEqual(620);
    // One line.
    expect(box.height).toBeLessThan(50);
  }
});

test('prints speed scores without times, and no line when everyone fits', async ({
  mount,
  page,
}) => {
  await printed(page, viewOf({ ...ten, scoring: 'speed', rows: ten.rows.slice(0, 2), more: 0 }));
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  const played = slideAt(page, 6);
  await expect(played.getByTestId(IDS.boardPoints)).toHaveText(['3,000', '2,700']);
  await expect(played).not.toContainText('more');
});

test('says nobody scored in place of the rows', async ({ mount, page }) => {
  const rows = ten.rows.map((row) => ({ ...row, place: 1, points: 0 }));
  await printed(page, viewOf({ ...ten, scoring: 'speed', rows, more: 990 }));
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  const played = slideAt(page, 6);
  await expect(played.getByTestId(IDS.headline)).toHaveText(SLOTS.title);
  await expect(played.getByTestId(IDS.nobodyScored)).toHaveText('Nobody scored this time');
  await expect(played.getByTestId(IDS.boardRow)).toHaveCount(0);
  await expect(played).not.toContainText('990');
  await expect(played.getByTestId('slide-frame')).toHaveAttribute('data-surface', 'light');
});

test('screenshot: the printed quiz with ten rows', async ({ mount, page }) => {
  await printed(page, viewOf(ten));
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  await expect(slideAt(page, 6)).toHaveScreenshot('quiz-print-ten-rows.png');
});
