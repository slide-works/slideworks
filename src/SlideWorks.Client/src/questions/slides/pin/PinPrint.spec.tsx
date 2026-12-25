import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../../AppRoutes';
import type { DeckPrintView } from '../../../api/types';
import { questionPrint } from '../../../test-support/fixtures/questionStates';
import { deckPrint } from '../../../test-support/fixtures/screens';
import { stubApi } from '../../../test-support/stubApi';
import { PINS, SIGN_UP } from './screens.helpers';
import { PIN_SLIDE_TEST_IDS as PIN } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const image = { image: 'img_signup', alt: 'Sign-up page' };
const entry = questionPrint('pin');

// The print fixture's deck with a pin slide after its five, and that slide's last round as the print route holds it.
const view: DeckPrintView = {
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
        slots: { question: 'Where did you get stuck signing up?', image },
      },
    ],
  },
  polls: [
    ...deckPrint.polls,
    {
      ...entry,
      slide: 6,
      ask: { type: 'pin', image },
      results: { type: 'pin', dots: PINS, busiest: { region: 'middle', count: 19 } },
    },
  ],
};

test('prints the heat map', async ({ mount, page }) => {
  await page.route('**/api/images/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: SIGN_UP }),
  );
  await stubApi(page, {
    [`/api/render/${view.deck.id}/session`]: { json: {} },
    [`/api/render/${view.deck.id}/print`]: { json: view },
  });
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/print/${view.deck.id}#token=print-token` },
  });
  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');

  await page.emulateMedia({ media: 'print' });

  const slide = page.locator('[data-testid="print-slide"][data-slide="6"]');
  const heat = slide.getByTestId(PIN.heat);
  await expect(heat).toBeVisible();
  const picture = (await slide.getByRole('img', { name: image.alt }).boundingBox())!;
  const drawn = (await heat.boundingBox())!;
  for (const side of ['x', 'y', 'width', 'height'] as const)
    expect(drawn[side]).toBeCloseTo(picture[side], 0);
  const painted = await heat.evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    return data.filter((value, index) => index % 4 === 3 && value > 0).length;
  });
  expect(painted).toBeGreaterThan(1000);
  // The slide is in the PDF with its heat map as a bitmap: the picture itself is drawn as shapes.
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString(
    'latin1',
  );
  expect(pdf).toContain('/Subtype /Image');
});
