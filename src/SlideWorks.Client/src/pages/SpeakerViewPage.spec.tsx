import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import messages from '@contracts/speaker-view-messages.json' with { type: 'json' };
import { AppRoutes } from '../AppRoutes';
import { sampleDeck } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

const TOKEN = 'speaker-token';
const renderPath = `/api/render/${sampleDeck.id}`;
const route = `/render/${sampleDeck.id}/speaker#token=${TOKEN}`;
const stubRender = (page: Page, read: { status?: number; json?: unknown } = { json: sampleDeck }) =>
  stubApi(page, { [`${renderPath}/session`]: { json: {} }, [renderPath]: read });

// Stands in for the WebView bridge: every string the page posts to the app lands in window.__toApp.
async function bridge(page: Page) {
  await page.evaluate(() => {
    const sent: string[] = [];
    (window as unknown as { __toApp: string[] }).__toApp = sent;
    (window as unknown as { ReactNativeWebView: unknown }).ReactNativeWebView = {
      postMessage: (data: string) => sent.push(data),
    };
  });
}
const fromPage = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __toApp: string[] }).__toApp.map((m) => JSON.parse(m)),
  );
const toPage = (page: Page, message: unknown) =>
  page.evaluate((m) => window.postMessage(JSON.stringify(m), '*'), message);

test('speaker view posts ready with the slide count after load', async ({ mount, page }) => {
  await bridge(page);
  await stubRender(page);

  await mount(<AppRoutes />, { hooksConfig: { route } });

  await expect
    .poll(() => fromPage(page))
    .toEqual([{ ...messages.fromPage.ready, slides: sampleDeck.slides.length }]);
});

test('speaker view renders the slide a show message names and replies shown', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);
  const stepped = sampleDeck.slides.find((s) => s.steps > 0)!;

  await toPage(page, { ...messages.toPage.show, slide: stepped.number, step: 1 });

  const root = page.getByTestId('speaker-view-page');
  await expect(root).toHaveAttribute('data-slide', String(stepped.number));
  await expect(root).toHaveAttribute('data-step', '1');
  await expect(
    page.locator(`[data-testid="player-slide-${stepped.number}"][data-active="true"]`),
  ).toHaveCount(1);
  await expect
    .poll(async () => (await fromPage(page)).at(-1))
    .toEqual({
      ...messages.fromPage.shown,
      slide: stepped.number,
      step: 1,
    });
});

test('speaker view shows black on black and ignores a slide out of range', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  await toPage(page, { type: 'show', slide: 999, step: 0, black: false });
  await toPage(page, { type: 'show', slide: 1, step: 0, black: true });

  await expect(page.getByTestId('speaker-view-page')).toHaveAttribute('data-black', 'true');
  await expect(page.getByTestId('player-slide-1')).toHaveCount(0);
  expect((await fromPage(page)).filter((m) => m.type === 'shown')).toEqual([
    { type: 'shown', slide: 1, step: 0 },
  ]);
});

test('speaker view loads the deck again on reload and posts ready again', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  await toPage(page, messages.toPage.reload);

  await expect
    .poll(async () => (await fromPage(page)).map((m) => m.type))
    .toEqual(['ready', 'ready']);
});

for (const status of [401, 404]) {
  test(`speaker view posts expired when the token is rejected with ${status}`, async ({
    mount,
    page,
  }) => {
    await bridge(page);
    await stubApi(page, { [`${renderPath}/session`]: { status, json: { error: 'no' } } });

    await mount(<AppRoutes />, { hooksConfig: { route } });

    await expect.poll(() => fromPage(page)).toEqual([messages.fromPage.expired]);
  });
}

test('speaker view posts expired when the token is missing, and never navigates', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  const navigated: string[] = [];
  page.on('framenavigated', (frame) => navigated.push(frame.url()));

  await mount(<AppRoutes />, { hooksConfig: { route: `/render/${sampleDeck.id}/speaker` } });

  await expect.poll(() => fromPage(page)).toEqual([messages.fromPage.expired]);
  expect(navigated).toEqual([]);
});
