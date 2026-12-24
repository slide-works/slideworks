import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import type { DeckPrintView } from '../api/types';
import { SCALES_SLIDE_TEST_IDS as SCALES } from '../questions/slides/scales/testIds';
import { QUESTION_SLIDE_TEST_IDS as IDS, questionValueTestId } from '../questions/slides/testIds';
import { deckPrint } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

test.use({ viewport: { width: 1920, height: 1080 } });

const statements = ['We know who our users are', 'We talk about what went wrong'];

// The print fixture's deck with a scales slide after its five, and that slide's last round as the print route holds it.
const view: DeckPrintView = {
  ...deckPrint,
  deck: {
    ...deckPrint.deck,
    slides: [
      ...deckPrint.deck.slides,
      {
        number: 6,
        layout: 'scales',
        part: null,
        deepDive: false,
        surface: 'light',
        steps: 0,
        slots: { question: 'How true is this of our team today?', statements },
      },
    ],
  },
  polls: [
    ...deckPrint.polls,
    {
      slide: 6,
      phase: 'closed',
      number: 1,
      answered: 3,
      counts: [],
      answerShown: false,
      correct: null,
      pick: 'one',
      max: null,
      answers: 'choice',
      replies: [],
      words: [],
      ask: { type: 'scales', min: 1, max: 5, minLabel: null, maxLabel: null },
      results: {
        type: 'scales',
        rows: [
          { average: 4.3, counts: [0, 0, 0, 2, 1] },
          { average: 2.3, counts: [0, 2, 1, 0, 0] },
        ],
      },
    },
  ],
};

test('prints a question with its last results', async ({ mount, page }) => {
  await page.route(`**/api/images/img_logo0001`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubApi(page, {
    [`/api/render/${view.deck.id}/session`]: { json: {} },
    [`/api/render/${view.deck.id}/print`]: { json: view },
  });

  await mount(<AppRoutes />, {
    hooksConfig: { route: `/print/${view.deck.id}#token=print-token` },
  });

  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  const slide = page.locator('[data-testid="print-slide"][data-slide="6"]');
  await expect(slide.getByTestId(IDS.rows).locator('li')).toContainText(statements);
  await expect(slide.getByTestId(questionValueTestId(0))).toHaveText('4.3');
  await expect(slide.getByTestId(questionValueTestId(1))).toHaveText('2.3');
  await expect(slide.getByTestId(SCALES.curve)).toHaveCount(2);
  await expect(slide.getByTestId(IDS.state)).toHaveAttribute('data-phase', 'closed');
  await expect(slide.getByTestId(IDS.hiddenNote)).toHaveCount(0);
});
