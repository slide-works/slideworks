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

const shownMessages = async (page: Page) =>
  (await fromPage(page)).filter((m) => m.type === 'shown');

// Events reach the page in order, so once the page has answered a distinct marker show (slide 1, step 0, which no spec
// above sends), everything sent before it has been handled. Returns the marker's reply.
async function settle(page: Page) {
  const marker = { type: 'shown', slide: 1, step: 0 };
  await toPage(page, { type: 'show', slide: 1, step: 0, black: false });
  await expect.poll(async () => (await shownMessages(page)).at(-1)).toEqual(marker);
  return marker;
}

test('speaker view handles a show delivered on document, as Android does', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  await page.evaluate((m) => {
    document.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(m) }));
  }, messages.toPage.show);

  await expect.poll(() => shownMessages(page)).toHaveLength(1);
});

test('speaker view handles one event once when it reaches both window and document', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  const shown = messages.toPage.show;
  const shownSlide = sampleDeck.slides.find((s) => s.number === shown.slide)!;
  // The same event object, delivered in two separate browser tasks: without the WeakSet each delivery is its own show.
  await page.evaluate((m) => {
    const event = new MessageEvent('message', { data: JSON.stringify(m) });
    (window as unknown as { __event: Event }).__event = event;
    document.dispatchEvent(event);
  }, messages.toPage.show);
  await expect.poll(() => shownMessages(page)).toHaveLength(1);
  await page.evaluate(() =>
    window.dispatchEvent((window as unknown as { __event: Event }).__event),
  );

  const marker = await settle(page);
  expect(await shownMessages(page)).toEqual([
    { type: 'shown', slide: shown.slide, step: Math.min(shown.step, shownSlide.steps) },
    marker,
  ]);
});

test('speaker view answers two separate shows with identical payloads each time', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  await toPage(page, messages.toPage.show);
  await toPage(page, messages.toPage.show);

  await expect.poll(() => shownMessages(page)).toHaveLength(2);
});

test('speaker view clamps a step beyond the slide and a negative step', async ({ mount, page }) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);
  const stepped = sampleDeck.slides.find((s) => s.steps > 0)!;
  const root = page.getByTestId('speaker-view-page');

  await toPage(page, { type: 'show', slide: stepped.number, step: 99, black: false });
  await expect(root).toHaveAttribute('data-step', String(stepped.steps));

  await toPage(page, { type: 'show', slide: stepped.number, step: -3, black: false });
  await expect(root).toHaveAttribute('data-step', '0');
});

test('speaker view ignores a message that comes from a frame embedded in a slide', async ({
  mount,
  page,
}) => {
  await bridge(page);
  await stubRender(page);
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  await page.evaluate((m) => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    window.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify(m), source: frame.contentWindow }),
    );
  }, messages.toPage.show);

  const marker = await settle(page);
  expect(await shownMessages(page)).toEqual([marker]);
});

test('speaker view reads the deck with no-store', async ({ mount, page }) => {
  await bridge(page);
  await stubRender(page);
  // The stubbed route answers before the browser adds its own headers, so record the fetch's cache mode itself.
  await page.evaluate(() => {
    const modes: Record<string, string | undefined> = {};
    (window as unknown as { __cacheModes: typeof modes }).__cacheModes = modes;
    const original = window.fetch.bind(window);
    window.fetch = (input, init) => {
      modes[`${init?.method ?? 'GET'} ${String(input)}`] = init?.cache;
      return original(input, init);
    };
  });
  await mount(<AppRoutes />, { hooksConfig: { route } });
  await expect.poll(async () => (await fromPage(page)).length).toBe(1);

  const modes = await page.evaluate(
    () => (window as unknown as { __cacheModes: Record<string, string> }).__cacheModes,
  );
  expect(modes[`GET ${renderPath}`]).toBe('no-store');
});
