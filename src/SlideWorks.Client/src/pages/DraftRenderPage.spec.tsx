import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { QA_SLIDE_TEST_IDS } from '../qa/testIds';
import { sampleDeck } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

const TOKEN = 'draft-token';
const ROUTE = `/render/draft#token=${TOKEN}&template=talk&version=0`;
const IMAGE = 'sample-image.png';

const quote = {
  number: 1,
  layout: 'quote',
  part: null,
  deepDive: false,
  surface: 'light',
  steps: 0,
  slots: { quote: 'Ship it', attribution: 'Sam Rivera' },
};
const picture = {
  ...quote,
  number: 2,
  layout: 'image',
  slots: { headline: 'Numbers', image: { image: IMAGE, alt: 'A chart' } },
};

const stubDraft = (page: Page, slides: unknown[], refused: unknown[] = []) =>
  stubApi(page, {
    '/api/render/draft%3Atalk%400/session': { json: {} },
    '/api/render/draft': {
      json: { view: { ...sampleDeck, id: 'draft', parts: [], slides }, refused },
    },
  });

const slidesFile = (slides: unknown[]) => ({
  name: 'slides.json',
  mimeType: 'application/json',
  buffer: Buffer.from(JSON.stringify({ title: 'Q3 roadmap', slides })),
});

async function choose(page: Page, slides: unknown[]) {
  await page.getByTestId('draft-images').setInputFiles(`src/test-support/fixtures/${IMAGE}`);
  await page.getByTestId('draft-slides').setInputFiles(slidesFile(slides));
}

test('draft page draws both slides ready, the image from the chosen file, and sends only its name', async ({
  mount,
  page,
}) => {
  await stubDraft(page, [quote, picture]);
  const images: string[] = [];
  const posted: { token: string | undefined; body: unknown }[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/images/')) images.push(path);
    if (path === '/api/render/draft') {
      posted.push({ token: request.headers()['x-render-token'], body: request.postDataJSON() });
    }
  });

  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, [{ layout: 'quote' }, { layout: 'image' }]);

  await expect(page.getByTestId('draft-page')).toHaveAttribute('data-settled', 'true');
  const slides = page.getByTestId('draft-slide');
  await expect(slides).toHaveCount(2);
  for (const slide of await slides.all()) {
    await expect(slide).toHaveAttribute('data-ready', 'true');
    await expect(slide).toHaveAttribute('data-checks', /^\[/);
  }
  await expect(page.getByTestId('image-picture')).toHaveAttribute('src', /^blob:/);
  expect(images).toEqual([]);
  expect(posted).toEqual([
    {
      token: TOKEN,
      body: {
        template: 'talk',
        version: 0,
        title: 'Q3 roadmap',
        slides: [{ layout: 'quote' }, { layout: 'image' }],
        images: [IMAGE],
      },
    },
  ]);
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

test('draft page draws poll, Q&A and join slides with no live talk behind them', async ({
  mount,
  page,
}) => {
  const join = { ...quote, layout: 'join', slots: {} };
  const poll = {
    ...quote,
    number: 2,
    layout: 'poll',
    slots: { question: 'Which first?', options: ['Speed', 'Cost'] },
  };
  const qa = { ...quote, number: 3, layout: 'qa', slots: {} };
  await stubApi(page, {
    '/api/render/draft%3Atalk%400/session': { json: {} },
    '/api/render/draft': {
      json: {
        view: {
          ...sampleDeck,
          id: 'draft',
          parts: [],
          join: { ...sampleDeck.join, live: false },
          slides: [join, poll, qa],
        },
        refused: [],
      },
    },
  });
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/') || path.startsWith('/hubs/')) requests.push(path);
  });

  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, [{ layout: 'join' }, { layout: 'poll' }, { layout: 'qa' }]);

  await expect(page.getByTestId('draft-page')).toHaveAttribute('data-settled', 'true');
  const slides = page.getByTestId('draft-slide');
  await expect(slides).toHaveCount(3);
  for (const slide of await slides.all()) {
    await expect(slide).toHaveAttribute('data-ready', 'true');
  }
  await expect(page.getByTestId('layout-join')).toBeVisible();
  await expect(page.getByTestId('layout-poll')).toContainText('Which first?');
  await expect(page.getByTestId(QA_SLIDE_TEST_IDS.notLivePill)).toBeVisible();
  expect(requests).toEqual(['/api/render/draft%3Atalk%400/session', '/api/render/draft']);
});

test('draft page shows a refused slide with its error beside the drawn one', async ({
  mount,
  page,
}) => {
  await stubDraft(page, [quote], [{ number: 2, layout: 'table', error: 'table.rows: too many' }]);

  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, [{ layout: 'quote' }, { layout: 'table' }]);

  await expect(page.getByTestId('draft-page')).toHaveAttribute('data-settled', 'true');
  const slides = page.getByTestId('draft-slide');
  await expect(slides.nth(0)).toHaveAttribute('data-ready', 'true');
  await expect(slides.nth(1)).toHaveAttribute('data-slide', '2');
  await expect(slides.nth(1)).toHaveAttribute('data-error', 'table.rows: too many');
  await expect(slides.nth(1)).not.toHaveAttribute('data-ready', /.*/);
});

test('draft page without a token says so and asks the server nothing', async ({ mount, page }) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(request.url());
  });

  await mount(<AppRoutes />, { hooksConfig: { route: '/render/draft' } });
  await choose(page, [{ layout: 'quote' }]);

  const root = page.getByTestId('draft-page');
  await expect(root).toHaveAttribute('data-error', 'Render token missing');
  await expect(root).toHaveAttribute('data-settled', 'true');
  expect(requests).toEqual([]);
});

test('draws only the slide asked for and keeps the total', async ({ mount, page }) => {
  const second = { ...quote, number: 2 };
  const third = { ...quote, number: 3 };
  await stubDraft(page, [quote, second, third]);
  const posted: unknown[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/render/draft')
      posted.push(request.postDataJSON());
  });

  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('draft-slides').setInputFiles({
    name: 'slides.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ title: 'Q3 roadmap', slides: [{}, {}, {}], only: 2, images: [IMAGE] }),
    ),
  });

  await expect(page.getByTestId('draft-page')).toHaveAttribute('data-settled', 'true');
  const slides = page.getByTestId('draft-slide');
  await expect(slides).toHaveCount(1);
  await expect(slides).toHaveAttribute('data-slide', '2');
  await expect(slides).toHaveAttribute('data-ready', 'true');
  await expect(slides).toContainText('2 / 3');
  expect(posted).toEqual([
    { template: 'talk', version: 0, title: 'Q3 roadmap', slides: [{}, {}, {}], images: [IMAGE] },
  ]);
});
