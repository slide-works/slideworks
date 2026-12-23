import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';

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
