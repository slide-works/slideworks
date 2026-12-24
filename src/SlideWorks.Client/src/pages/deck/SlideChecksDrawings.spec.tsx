import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DeckPageChecksHarness } from '../../test-support/DeckPageChecksHarness';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { deckPage } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';

const route = { hooksConfig: { route: `/decks/${deckPage.id}` } };
const deckPath = `/api/decks/${deckPage.id}`;

test.beforeEach(async ({ page }) => {
  await page.route('**/api/looks', (r) =>
    r.fulfill({
      json: { templates: TEMPLATES.map(looksTemplateOf), palettes: PALETTES.map(looksPaletteOf) },
    }),
  );
  await page.route(`**${deckPage.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubApi(page, { [deckPath]: { json: deckPage } });
});

// Puts a pending drawing in every thumbnail's slide frame as it appears. It turns "done" after 60 animation frames, or,
// for the slide named, "failed" with a reason. Each call of the stand-in measure records whether every drawing was done.
async function slowDrawings(page: Page, failing?: number) {
  await page.evaluate((failingSlide) => {
    const FRAMES = 60;
    const drawings: Element[] = [];
    const seen = new Set<Element>();
    const probe = (frame: Element) => {
      if (seen.has(frame)) return;
      seen.add(frame);
      const slide = Number(frame.closest('[data-slide]')?.getAttribute('data-slide'));
      const drawing = document.createElement('div');
      drawing.setAttribute('data-drawing', 'pending');
      frame.append(drawing);
      drawings.push(drawing);
      let left = FRAMES;
      const tick = () => {
        if (--left > 0) return requestAnimationFrame(tick);
        if (slide === failingSlide) {
          drawing.setAttribute('data-drawing-error', 'the chart has no data');
          drawing.setAttribute('data-drawing', 'failed');
        } else drawing.setAttribute('data-drawing', 'done');
        return undefined;
      };
      requestAnimationFrame(tick);
    };
    const doneWhenMeasured: boolean[] = [];
    (window as unknown as { doneWhenMeasured: boolean[] }).doneWhenMeasured = doneWhenMeasured;
    // The harness's stand-in measure appends to this list; ours notes the drawings' state on every append.
    window.swMeasureCalls = Object.assign([] as number[], {
      push(this: number[], ...slides: number[]) {
        doneWhenMeasured.push(
          drawings.every((drawing) => drawing.getAttribute('data-drawing') !== 'pending'),
        );
        return Array.prototype.push.apply(this, slides);
      },
    });
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches('[data-testid="slide-frame"]')) probe(node);
          node.querySelectorAll('[data-testid="slide-frame"]').forEach(probe);
        }
    }).observe(document, { subtree: true, childList: true });
  }, failing);
}

test('the deck page measures a thumbnail only once its drawings are done', async ({
  mount,
  page,
}) => {
  await slowDrawings(page);
  await mount(<DeckPageChecksHarness measured={[]} />, route);

  await expect(page.getByTestId('deck-thumb').first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.swMeasureCalls?.length ?? 0))
    .toBe(deckPage.slides.length);
  const states = await page.evaluate(
    () => (window as unknown as { doneWhenMeasured: boolean[] }).doneWhenMeasured,
  );
  expect(states).toEqual(deckPage.slides.map(() => true));
});

test('the deck page leaves a slide unchecked when its drawing fails', async ({ mount, page }) => {
  await slowDrawings(page, 2);
  await mount(<DeckPageChecksHarness measured={[]} />, route);

  await expect
    .poll(() => page.evaluate(() => window.swMeasureCalls?.length ?? 0))
    .toBe(deckPage.slides.length - 1);
  expect(await page.evaluate(() => window.swMeasureCalls)).not.toContain(2);
  await page.getByTestId('deck-thumb').nth(1).click();
  await expect(page.getByTestId('slide-checks-unchecked')).toHaveText('Could not check slide 2.');
});
