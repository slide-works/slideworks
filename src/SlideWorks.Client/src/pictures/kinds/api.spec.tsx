import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';

const ROUTE = '/render/picture#token=api-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

// The guide's own sample, so the guide cannot drift from what is drawn.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/api.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: Record<string, unknown>;
};

const fileOf = (overrides: Record<string, unknown>, data: Record<string, unknown> = {}) => ({
  name: 'picture.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      ...sample,
      look: sampleDeck.look,
      ...overrides,
      data: { ...sample.data, ...data },
    }),
  ),
});

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

test('api picture draws the guide sample with the request beside its response', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));

  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
  const [request, response] = [picture.getByLabel('Request'), picture.getByLabel('Response')];
  await expect(request).toContainText('POST');
  await expect(request).toContainText('/v2/rates');
  await expect(request).toContainText('harbour-loft');
  await expect(response).toContainText('200');
  await expect(response).toContainText('41 ms');
  const [left, right] = [await request.boundingBox(), await response.boundingBox()];
  expect(left!.x + left!.width).toBeLessThan(right!.x);
  expect(left!.y).toBeCloseTo(right!.y, 0);
  await expect(picture.getByRole('figure')).toHaveAccessibleName(
    'POST /v2/rates answers 200, 41 ms',
  );
});

for (const [status, pill] of [
  [200, 'good'],
  [204, 'good'],
  [301, 'warn'],
  [404, 'warn'],
  [503, 'bad'],
] as const) {
  test(`api picture draws status ${status} with its number in the ${pill} colour`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({}, { status }));

    const number = picture.getByLabel('Response').getByText(String(status), { exact: true });
    await expect(number).toBeVisible();
    const colours = await number.evaluate((el) => {
      const style = getComputedStyle(el);
      return { ink: style.color, background: style.backgroundColor };
    });
    const expected = await page.evaluate((name) => {
      const probe = document.createElement('i');
      document.querySelector('[data-testid="picture"]')!.append(probe);
      probe.style.color = `var(--sw-${name}-ink)`;
      probe.style.backgroundColor = `var(--sw-${name}-soft)`;
      const style = getComputedStyle(probe);
      return { ink: style.color, background: style.backgroundColor };
    }, pill);
    expect(colours).toEqual(expected);
  });
}

test('api picture draws a call with no request as one card with the method, path and status', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf({}, { method: 'GET', request: undefined, note: undefined }),
  );

  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
  await expect(picture.getByLabel('Request')).toHaveCount(0);
  const card = picture.getByLabel('Response');
  await expect(card).toContainText('GET');
  await expect(card).toContainText('/v2/rates');
  await expect(card).toContainText('200');
});

test('api picture stacks the request over the response in a narrow slot', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-right' },
      { request: '{ "stay": "harbour-loft" }', response: '{ "total": 406 }' },
    ),
  );

  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
  const [top, bottom] = [
    await picture.getByLabel('Request').boundingBox(),
    await picture.getByLabel('Response').boundingBox(),
  ];
  expect(top!.y + top!.height).toBeLessThan(bottom!.y);
});

const bodyOf = (picture: ReturnType<Page['getByTestId']>, label: string) =>
  picture.getByLabel(label).locator('pre');

test('api picture draws its code in the code font and waits for it', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  await expect(picture.getByRole('figure')).toHaveAttribute('data-code-font', '');
  const family = await bodyOf(picture, 'Response').evaluate(
    (el) => getComputedStyle(el).fontFamily,
  );
  expect(family).toContain('JetBrains Mono');
  await expect(bodyOf(picture, 'Response')).toHaveAttribute('data-drawing', 'done');
});

test('api picture colours a JSON body, and leaves another kind of body in one colour', async ({
  mount,
  page,
}) => {
  const json = await draw(mount, page, fileOf({}));
  const coloursOf = (body: ReturnType<typeof bodyOf>) =>
    body
      .locator('span > span')
      .evaluateAll((spans) => [...new Set(spans.map((span) => getComputedStyle(span).color))]);
  expect((await coloursOf(bodyOf(json, 'Response'))).length).toBeGreaterThan(1);
  expect((await coloursOf(bodyOf(json, 'Request'))).length).toBeGreaterThan(1);
});

test('api picture leaves a body that is not JSON plain and says nothing is pending', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, { response: 'OK\nplain text, not JSON' }));

  const body = bodyOf(picture, 'Response');
  await expect(body).not.toHaveAttribute('data-drawing', /.*/);
  const colours = await body
    .locator('span > span')
    .evaluateAll((spans) => [...new Set(spans.map((span) => getComputedStyle(span).color))]);
  expect(colours).toHaveLength(1);
});

test('api picture stays plain and readable, with no error, when the colours fail to load', async ({
  mount,
  page,
}) => {
  await page.route(/\/json-[^/]*\.js/, (route) => route.abort());
  const picture = await draw(mount, page, fileOf({}));

  const body = bodyOf(picture, 'Response');
  await expect(body).toHaveAttribute('data-drawing', 'failed');
  await expect(body).not.toHaveAttribute('data-drawing-error', /.*/);
  await expect(body).toContainText('"currency"');
  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
});

test('api picture draws both bodies at one size, large in a mostly empty card and never under 20 px', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}));
  const sizes = await picture
    .locator('pre')
    .evaluateAll((pres) => pres.map((pre) => parseFloat(getComputedStyle(pre).fontSize)));
  expect(sizes).toHaveLength(2);
  expect(sizes[0]).toBe(sizes[1]);
  expect(sizes[0]).toBeGreaterThan(24);
  expect(sizes[0]).toBeLessThanOrEqual(32);
});

test('api picture gives its data in words that are not drawn', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));

  const words = picture.locator('figcaption');
  await expect(words).toContainText('POST /v2/rates answers 200');
  await expect(words).toContainText('The request body is');
  await expect(words).toContainText('The response body is');
  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
});

test('screenshot: api picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}));
  await expect(picture).toHaveScreenshot('api-light.png');
});

test('screenshot: api picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({ surface: 'dark' }));
  await expect(picture).toHaveScreenshot('api-dark.png');
});

test('screenshot: api picture with a server error in the slot beside the points', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-points' },
      {
        method: 'PUT',
        path: '/v2/stays/harbour-loft',
        request: '{ "nights": 3 }',
        status: 503,
        response: '{ "error": "busy" }',
        note: undefined,
      },
    ),
  );
  await expect(picture).toHaveScreenshot('api-error-points.png');
});

// As much as fits at the smallest type: 12 lines, each as wide as a card holds at 20 px.
const bodyOfLines = (lines: number, value: number) =>
  JSON.stringify(
    Object.fromEntries(Array.from({ length: lines - 2 }, (_, i) => [`k${i}`, 'v'.repeat(value)])),
    null,
    2,
  );

test('screenshot: api picture with the longest bodies allowed', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf({}, { request: bodyOfLines(12, 30), response: bodyOfLines(12, 38) }),
  );
  await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
  await expect(picture).toHaveScreenshot('api-longest.png');
});

// On the Midnight palette even the light surface has a dark card (D15), and the code colours follow the card's real
// colour, not the surface setting.
for (const palette of palettes.palettes) {
  for (const surface of ['light', 'dark'] as const) {
    test(`api picture's code reads at 4.5:1 on the ${palette.name} card, ${surface} surface`, async ({
      mount,
      page,
    }) => {
      const look = {
        ...sampleDeck.look,
        palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
      };
      const picture = await draw(mount, page, fileOf({ look, surface }));

      await expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
      for (const label of ['Request', 'Response']) {
        const read = await picture.getByLabel(label).evaluate((card) => {
          // A computed colour may be rgb() or color(srgb …): a canvas turns either into plain bytes.
          const context = document.createElement('canvas').getContext('2d', {
            willReadFrequently: true,
          })!;
          const hex = (colour: string) => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = colour;
            context.fillRect(0, 0, 1, 1);
            const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
            return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
          };
          const ground = hex(getComputedStyle(card).backgroundColor);
          const colours = [...card.querySelectorAll('pre span > span')].map((span) =>
            hex(getComputedStyle(span).color),
          );
          return { ground, colours: [...new Set(colours)] };
        });
        expect(read.colours.length).toBeGreaterThan(1);
        const worst = Math.min(...read.colours.map((colour) => contrastRatio(colour, read.ground)));
        expect(
          worst,
          `${label}: ${read.colours.join(' ')} on ${read.ground}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
}
