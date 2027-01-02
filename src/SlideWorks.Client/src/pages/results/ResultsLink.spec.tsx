import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { emptyTalkList, talk, talkList } from '../../test-support/fixtures/talkResults';
import { settle } from '../../test-support/gate';
import { fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import type { TalkList } from './types';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `${deckPath}/results`;
const route = { hooksConfig: { route: `/decks/${deckPage.id}` } };

// The deck's list of talks as the server has it now, and how often it was asked.
async function serve(page: Page, list: TalkList = talkList) {
  const server = { list, status: 200, reads: 0 };
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await page.route(`**${listPath}`, (call) => {
    server.reads += 1;
    return call.fulfill({ status: server.status, json: server.status === 200 ? server.list : {} });
  });
  return server;
}

test('ResultsLink_WhenATalkHasAnswers_ShouldOpenTheResults', async ({ mount, page }) => {
  // The deck page's hub, as the server has it: leaving the page says goodbye to it.
  await stubDeckHub(page);
  await serve(page);
  await page.route(`**${listPath}/${talk.id}`, (call) => call.fulfill({ json: talk }));
  await mount(<AppRoutes />, route);
  const link = page.getByTestId(IDS.link);

  await expect(link).toHaveText('Results');
  await expect(link).toHaveAttribute('href', `/decks/${deckPage.id}/results`);
  await link.click();

  await expect(page.getByTestId(IDS.title)).toHaveText('Results: Ship smaller');
});

test('ResultsLink_WhenNoTalkHasAnswers_ShouldNotShow', async ({ mount, page }) => {
  const server = await serve(page, emptyTalkList);
  await mount(<AppRoutes />, route);

  await expect.poll(() => server.reads).toBeGreaterThan(0);
  await settle(page);
  await expect(page.getByTestId('deck-title')).toBeVisible();
  await expect(page.getByTestId(IDS.link)).toHaveCount(0);
});

for (const status of [403, 500]) {
  test(`ResultsLink_WhenTheReadFailsWith${status}_ShouldNotShow`, async ({ mount, page }) => {
    const server = await serve(page);
    server.status = status;
    await mount(<AppRoutes />, route);

    await expect.poll(() => server.reads).toBeGreaterThan(0);
    await settle(page);
    await expect(page.getByTestId('deck-title')).toBeVisible();
    await expect(page.getByTestId(IDS.link)).toHaveCount(0);
  });
}

// The deck page over a hub, once it has joined and read what it reads again then.
async function openLive(page: Page, mount: () => Promise<unknown>, list: TalkList) {
  const hub = await stubDeckHub(page);
  const server = await serve(page, list);
  await mount();
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await expect.poll(() => server.reads).toBeGreaterThan(0);
  await settle(page);
  return { hub, server };
}

test('ResultsLink_WhenATalkEndsWhileThePageIsOpen_ShouldShow', async ({ mount, page }) => {
  const { hub, server } = await openLive(page, () => mount(<AppRoutes />, route), emptyTalkList);
  await expect(page.getByTestId(IDS.link)).toHaveCount(0);

  server.list = talkList;
  hub.push({ type: 'liveChanged', deckId: deckPage.id });

  await expect(page.getByTestId(IDS.link)).toBeVisible();
});

test('ResultsLink_WhenALaterReadFails_ShouldStay', async ({ mount, page }) => {
  const { hub, server } = await openLive(page, () => mount(<AppRoutes />, route), talkList);
  await expect(page.getByTestId(IDS.link)).toBeVisible();

  server.status = 500;
  const before = server.reads;
  hub.push({ type: 'liveChanged', deckId: deckPage.id });

  await expect.poll(() => server.reads).toBeGreaterThan(before);
  await settle(page);
  await expect(page.getByTestId(IDS.link)).toBeVisible();
});

for (const [size, width, hasTouch] of [
  ['wide', 1280, false],
  // A phone: its buttons are the touch screen's height.
  ['at 360 px', 360, true],
] as const) {
  test.describe(size, () => {
    test.use({ hasTouch, viewport: { width, height: 800 } });

    test(`screenshot: ResultsLink in the header, ${size}`, async ({ mount, page }) => {
      await serve(page);
      await mount(<AppRoutes />, route);
      await expect(page.getByTestId(IDS.link)).toBeVisible();
      await fontsLoaded(page);

      await expect(page.getByTestId('deck-title').locator('..')).toHaveScreenshot(
        `results-link-header-${width}.png`,
      );
    });
  });
}
