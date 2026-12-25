import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import type { DeckPrintView } from '../api/types';
import { PINS, SIGN_UP } from '../questions/slides/pin/screens.helpers';
import { PIN_SLIDE_TEST_IDS as PIN } from '../questions/slides/pin/testIds';
import { SCALES_SLIDE_TEST_IDS as SCALES } from '../questions/slides/scales/testIds';
import { QUESTION_SLIDE_TEST_IDS as IDS, questionValueTestId } from '../questions/slides/testIds';
import { questionControlView, questionPrint } from '../test-support/fixtures/questionStates';
import { deckPrint } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

test.use({ viewport: { width: 1920, height: 1080 } });

// The question's print entry as the server sends it (questions.json), and the slide it belongs to.
const entry = questionPrint('scales');
const statements = questionControlView('scales').options;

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
  polls: [...deckPrint.polls, { ...entry, slide: 6 }],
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
  await expect(slide.getByTestId(questionValueTestId(0))).toHaveText('3.8');
  await expect(slide.getByTestId(questionValueTestId(1))).toHaveText('2.8');
  await expect(slide.getByTestId(SCALES.curve)).toHaveCount(4);
  await expect(slide.getByTestId(IDS.state)).toHaveAttribute('data-phase', 'closed');
  await expect(slide.getByTestId(IDS.hiddenNote)).toHaveCount(0);
});

const picture = { image: 'img_signup', alt: 'Sign-up page' };

// The print fixture's deck with a pin slide after its five, and that slide's last round.
const pinView: DeckPrintView = {
  ...deckPrint,
  deck: {
    ...deckPrint.deck,
    slides: [
      ...deckPrint.deck.slides,
      {
        number: 6,
        layout: 'pin',
        part: null,
        deepDive: false,
        surface: 'light',
        steps: 0,
        slots: { question: 'Where did you get stuck signing up?', image: picture },
      },
    ],
  },
  polls: [
    ...deckPrint.polls,
    {
      ...questionPrint('pin'),
      slide: 6,
      ask: { type: 'pin', image: picture },
      results: { type: 'pin', dots: PINS, busiest: { region: 'middle', count: 19 } },
    },
  ],
};

// The print route for the pin deck. The pin's picture is answered only when the test lets it go, with what it says.
async function heldPicture(page: Page, answer: { status?: number; body?: string }) {
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  const asked: string[] = [];
  await page.route('**/api/images/img_logo0001', (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await page.route(`**/api/images/${picture.image}`, async (route) => {
    asked.push(route.request().url());
    await held;
    await route.fulfill({ contentType: 'image/svg+xml', ...answer });
  });
  await stubApi(page, {
    [`/api/render/${pinView.deck.id}/session`]: { json: {} },
    [`/api/render/${pinView.deck.id}/print`]: { json: pinView },
  });
  return { asked, letGo };
}

// Lets the page draw this many frames, far more than it takes to say it is ready once nothing is left to wait for.
const frames = (page: Page, count: number) =>
  page.evaluate(async (left) => {
    await document.fonts.ready;
    for (let i = 0; i < left; i++)
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, count);

test("prints a pin's heat map after its picture has loaded", async ({ mount, page }) => {
  const { asked, letGo } = await heldPicture(page, { body: SIGN_UP });
  // How much of the heat map is painted at the moment the page says it is ready.
  await page.evaluate((heat) => {
    new MutationObserver((_, observer) => {
      const deck = document.querySelector('[data-testid="print-deck"][data-ready="true"]');
      if (deck === null) return;
      observer.disconnect();
      const canvas = deck.querySelector<HTMLCanvasElement>(`[data-testid="${heat}"]`);
      const data = canvas?.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
      const painted = data?.filter((value, index) => index % 4 === 3 && value > 0).length ?? 0;
      document.body.dataset.paintedWhenReady = String(painted);
    }).observe(document, { subtree: true, childList: true, attributes: true });
  }, PIN.heat);

  await mount(<AppRoutes />, {
    hooksConfig: { route: `/print/${pinView.deck.id}#token=print-token` },
  });

  await expect(page.getByTestId('print-slide')).toHaveCount(6);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await frames(page, 30);
  await expect(page.getByTestId('print-deck')).not.toHaveAttribute('data-ready', 'true');

  letGo();

  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  await expect
    .poll(() => page.evaluate(() => Number(document.body.dataset.paintedWhenReady)))
    .toBeGreaterThan(1000);
});

test("finishes with an error when a pin's picture fails", async ({ mount, page }) => {
  const { asked, letGo } = await heldPicture(page, { status: 404 });
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/print/${pinView.deck.id}#token=print-token` },
  });
  await expect.poll(() => asked.length).toBeGreaterThan(0);

  letGo();

  await expect(page.getByTestId('print-deck')).toHaveAttribute(
    'data-error',
    `Rendering failed: image ${picture.image}`,
  );
});
