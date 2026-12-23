import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { deckPrint, sampleDeck } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

// A drawing that finishes late, in every slide a page draws (C3): the page must not say ready until it is done.
// Installed into the already loaded page before the app mounts. It puts a pending drawing into each slide frame the moment the frame appears, turns it "done" after 60
// animation frames, and records the state of every drawing each time something says data-ready="true".
async function slowDrawingInEverySlide(page: Page) {
  await page.evaluate(() => {
    const FRAMES = 60;
    const seen = new Set<Element>();
    const atReady: string[] = [];
    (window as unknown as { atReady: string[] }).atReady = atReady;
    const probe = (frame: Element) => {
      if (seen.has(frame)) return;
      seen.add(frame);
      const drawing = document.createElement('div');
      drawing.setAttribute('data-testid', 'slow-drawing');
      drawing.setAttribute('data-drawing', 'pending');
      frame.append(drawing);
      let left = FRAMES;
      const tick = () => {
        if (--left > 0) requestAnimationFrame(tick);
        else drawing.setAttribute('data-drawing', 'done');
      };
      requestAnimationFrame(tick);
    };
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'childList') {
          for (const node of record.addedNodes) {
            if (!(node instanceof Element)) continue;
            if (node.matches('[data-testid="slide-frame"]')) probe(node);
            node.querySelectorAll('[data-testid="slide-frame"]').forEach(probe);
          }
        } else if ((record.target as Element).getAttribute('data-ready') === 'true') {
          for (const drawing of document.querySelectorAll('[data-testid="slow-drawing"]'))
            atReady.push(drawing.getAttribute('data-drawing') ?? '');
        }
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-ready'],
    });
  });
}

const drawingStatesAtReady = (page: Page) =>
  page.evaluate(() => (window as unknown as { atReady: string[] }).atReady);

test.use({ viewport: { width: 1920, height: 1080 } });

test('render page holds back ready until a slow drawing in the slide is done', async ({
  mount,
  page,
}) => {
  const path = `/api/render/${sampleDeck.id}`;
  await stubApi(page, { [`${path}/session`]: { json: {} }, [path]: { json: sampleDeck } });
  await slowDrawingInEverySlide(page);

  await mount(<AppRoutes />, {
    hooksConfig: { route: `/render/${sampleDeck.id}/1#token=slow` },
  });

  await expect(page.getByTestId('render-slide')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('slow-drawing')).toHaveAttribute('data-drawing', 'done');
  expect(await drawingStatesAtReady(page)).toEqual(['done']);
});

test('print page holds back ready until a slow drawing on every page is done', async ({
  mount,
  page,
}) => {
  const view = { ...deckPrint, deck: sampleDeck };
  await page.route(`**/api/images/img_logo0001`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubApi(page, {
    [`/api/render/${sampleDeck.id}/session`]: { json: {} },
    [`/api/render/${sampleDeck.id}/print`]: { json: view },
  });
  await slowDrawingInEverySlide(page);

  await mount(<AppRoutes />, { hooksConfig: { route: `/print/${sampleDeck.id}#token=slow` } });

  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  const states = await drawingStatesAtReady(page);
  expect(states).toHaveLength(sampleDeck.slides.length);
  expect(new Set(states)).toEqual(new Set(['done']));
});

test('draft page holds back each slide until its slow drawing is done', async ({ mount, page }) => {
  const slide = {
    number: 1,
    layout: 'quote',
    part: null,
    deepDive: false,
    surface: 'light',
    steps: 0,
    slots: { quote: 'Ship it', attribution: 'Sam Rivera' },
  };
  await stubApi(page, {
    '/api/render/draft%3Atalk%400/session': { json: {} },
    '/api/render/draft': {
      json: { view: { ...sampleDeck, id: 'draft', parts: [], slides: [slide] }, refused: [] },
    },
  });
  await slowDrawingInEverySlide(page);

  await mount(<AppRoutes />, {
    hooksConfig: { route: '/render/draft#token=slow&template=talk&version=0' },
  });
  await page.getByTestId('draft-slides').setInputFiles({
    name: 'slides.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ title: 'Q3', slides: [{ layout: 'quote' }] })),
  });

  await expect(page.getByTestId('draft-page')).toHaveAttribute('data-settled', 'true');
  await expect(page.getByTestId('slow-drawing')).toHaveAttribute('data-drawing', 'done');
  expect(await drawingStatesAtReady(page)).toEqual(['done']);
});
