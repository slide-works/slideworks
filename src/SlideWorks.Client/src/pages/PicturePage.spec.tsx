import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { sampleDeck } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

const TOKEN = 'picture-token';
const ROUTE = `/render/picture#token=${TOKEN}&template=talk&version=0`;
const SESSION = '/api/render/draft%3Atalk%400/session';
const FONT = '/api/render/draft%3Atalk%400/fonts/body.woff2';
const look = {
  ...sampleDeck.look,
  fonts: [{ role: 'body', family: 'Inter', weight: 400, style: 'normal', url: FONT }],
};

const call = {
  method: 'POST',
  path: '/v2/rates',
  request: '{\n  "stay": "harbour-loft",\n  "nights": 3\n}',
  status: 200,
  response: '{\n  "total": 406.00,\n  "currency": "EUR"\n}',
  note: '41 ms',
};

const pictureFile = (overrides: Record<string, unknown> = {}) => ({
  name: 'picture.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      kind: 'api',
      slot: 'image',
      surface: 'light',
      data: call,
      look,
      ...overrides,
    }),
  ),
});

async function stubSession(page: Page) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await page.route(`**${FONT}`, (route) => route.fulfill({ status: 404 }));
}

const choose = (page: Page, file: ReturnType<typeof pictureFile>) =>
  page.getByTestId('picture-file').setInputFiles(file);

const settled = (page: Page) => page.getByTestId('picture-page');

test('picture page draws the api sample at the slot size, on the card colour, and removes the token from the address', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  const sessions: (string | undefined)[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === SESSION)
      sessions.push(request.headers()['x-render-token']);
  });

  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile());

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(settled(page)).not.toHaveAttribute('data-error', /.*/);
  const picture = page.getByTestId('picture');
  expect(await picture.boundingBox()).toMatchObject({ width: 1680, height: 580 });
  await expect(picture).toContainText('/v2/rates');
  await expect(picture).toContainText('200');
  expect(await picture.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    'rgb(255, 255, 255)',
  );
  expect(sessions).toEqual([TOKEN]);
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

for (const [slot, width, height] of [
  ['image', 1680, 580],
  ['image-points', 936, 580],
  ['image-right', 856, 840],
  ['column', 820, 620],
] as const) {
  test(`picture page draws the ${slot} slot at exactly ${width} by ${height}`, async ({
    mount,
    page,
  }) => {
    await stubSession(page);
    await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
    await choose(page, pictureFile({ kind: 'line', slot, data: {} }));

    await expect(settled(page)).toHaveAttribute('data-settled', 'true');
    expect(await page.getByTestId('picture').boundingBox()).toMatchObject({ width, height });
  });
}

test('picture page draws on the dark surface with the dark card colour', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ surface: 'dark' }));

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(settled(page)).not.toHaveAttribute('data-error', /.*/);
  const picture = page.getByTestId('picture');
  await expect(picture).toHaveAttribute('data-surface', 'dark');
  expect(await picture.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
    'rgb(255, 255, 255)',
  );
});

test('picture page makes no request but the session and the template fonts', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  const requested: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/hubs/'))
      requested.push(`${request.method()} ${url.pathname}`);
  });
  await choose(page, pictureFile());

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  expect(requested).toEqual([`POST ${SESSION}`, `GET ${FONT}`]);
});

test('picture page says when there is no token', async ({ mount, page }) => {
  await mount(<AppRoutes />, { hooksConfig: { route: '/render/picture' } });

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(settled(page)).toHaveAttribute('data-error', 'Render token missing');
  await expect(page.getByTestId('picture-error')).toHaveText('Render token missing');
});

test('picture page says when the file is not JSON', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, { ...pictureFile(), buffer: Buffer.from('{ not json') });

  await expect(settled(page)).toHaveAttribute('data-error', 'The picture file is not JSON');
  await expect(page.getByTestId('picture')).toHaveCount(0);
});

test('picture page says which of kind, slot and surface it does not know, all at once', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ kind: 'pie', slot: 'banner', surface: 'sepia', data: {} }));

  await expect(settled(page)).toHaveAttribute(
    'data-error',
    [
      'kind: no picture called "pie"',
      'slot: use one of image, image-points, image-right, column',
      'surface: use "light" or "dark"',
    ].join('\n'),
  );
  await expect(page.getByTestId('picture')).toHaveCount(0);
});

test('picture page reports an unknown key in the data with its full path', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ data: { ...call, header: 'x' } }));

  await expect(settled(page)).toHaveAttribute('data-error', 'data.header: unknown field');
});

test('picture page shows three data errors at once', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ data: { ...call, method: 'TRACE', path: ' ', status: 99 } }));

  const expected = [
    "data.method: expected one of 'GET', 'POST', 'PUT', 'PATCH', 'DELETE' (got 'TRACE')",
    'data.path: must not be empty',
    'data.status: at least 100',
  ];
  await expect(settled(page)).toHaveAttribute('data-error', expected.join('\n'));
  await expect(page.getByTestId('picture-error')).toHaveText(expected.join('\n'));
});

test('picture page refuses a request with GET', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ data: { ...call, method: 'GET' } }));

  await expect(settled(page)).toHaveAttribute('data-error', 'data.request: not allowed with GET');
});

test('picture page says when an image the data names was not given', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await choose(page, pictureFile({ kind: 'line', data: { shot: { image: 'photo.png' } } }));

  await expect(settled(page)).toHaveAttribute('data-error', 'images: "photo.png" was not given');
});

test('picture page says when an image cannot be decoded', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-images').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from('this is not a picture'),
  });
  await choose(page, pictureFile({ kind: 'line', data: { shot: { image: 'photo.png' } } }));

  await expect(settled(page)).toHaveAttribute('data-error', `images: "photo.png" can't be read`);
});

test('picture page draws with an image the agent gave beside the file', async ({ mount, page }) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page
    .getByTestId('picture-images')
    .setInputFiles('src/test-support/fixtures/sample-image.png');
  await choose(page, pictureFile({ kind: 'line', data: { shot: { image: 'sample-image.png' } } }));

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(settled(page)).not.toHaveAttribute('data-error', /.*/);
  await expect(page.getByTestId('picture')).toHaveCount(1);
});

test('picture page refuses text that does not fit, with the sentence naming it', async ({
  mount,
  page,
}) => {
  await stubSession(page);
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  const response = Array.from({ length: 24 }, (_, line) => `row ${line}: value`).join('\n');
  await choose(page, pictureFile({ data: { ...call, response } }));

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(settled(page)).toHaveAttribute(
    'data-error',
    `Too much for this picture: "${response.slice(0, 30)}" doesn't fit. Use fewer or shorter entries, or a larger slot.`,
  );
});

test('picture page shows only the second file when it is chosen while the first is still drawing', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  await page.route(`**${FONT}`, (route) => route.fulfill({ status: 404 }));
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${SESSION}`, async (route) => {
    await held;
    await route.fulfill({ json: {} });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  // Every text a picture ever shows, from the moment it is in the page.
  await page.evaluate(() => {
    const shown: string[] = [];
    (window as unknown as { shown: string[] }).shown = shown;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="picture"]')?.textContent ?? '';
      if (text !== '' && !shown.includes(text)) shown.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });

  await choose(page, pictureFile({ data: { ...call, path: '/first' } }));
  await choose(page, pictureFile({ data: { ...call, path: '/second' } }));
  release();

  await expect(settled(page)).toHaveAttribute('data-settled', 'true');
  await expect(page.getByTestId('picture')).toContainText('/second');
  const shown = await page.evaluate(() => (window as unknown as { shown: string[] }).shown);
  expect(shown.filter((text) => text.includes('/first'))).toEqual([]);
  expect(shown.filter((text) => text.includes('/second'))).not.toEqual([]);
});
