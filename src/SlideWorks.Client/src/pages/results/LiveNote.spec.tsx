import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { talk, talkList } from '../../test-support/fixtures/talkResults';
import { gate } from '../../test-support/gate';
import { stubApi } from '../../test-support/stubApi';
import { LiveNote } from './LiveNote';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const [newest] = talkList.talks;
const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `${deckPath}/results`;
const route = { hooksConfig: { route: `/decks/${deckPage.id}/results` } };

async function serve(page: Page) {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: { ...deckPage, slides: [] } },
    [listPath]: { json: talkList },
  });
}

test('LiveNote_WhenLive_ShouldBeSaidOnce', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  await serve(page);
  let reads = 0;
  // Running, and one more has joined by the second read.
  await page.route(`**${listPath}/${newest.id}`, (request) =>
    request.fulfill({ json: { ...talk, live: true, joined: talk.joined + reads++ } }),
  );
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(IDS.factJoined)).toHaveText(`${talk.joined} joined`);
  await page.clock.runFor(100);
  await expect(page.getByTestId(IDS.liveNote)).toHaveText(
    'This talk is still runningThese are the answers so far. They update by themselves.',
  );
  const status = (await page.getByTestId(IDS.liveNote).locator('..').elementHandle())!;
  await expect(page.getByTestId(IDS.liveNote).locator('..')).toHaveRole('status');
  await status.evaluate((node) => {
    const changes = { count: 0 };
    Object.assign(window, { changes });
    new MutationObserver((records) => (changes.count += records.length)).observe(node, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  await page.clock.runFor(10_000);

  await expect(page.getByTestId(IDS.factJoined)).toHaveText(`${talk.joined + 1} joined`);
  await page.clock.runFor(100);
  // The same status, with nothing in it changed.
  expect(await status.evaluate((node) => node.isConnected)).toBe(true);
  expect(
    await page.evaluate(() => (window as never as { changes: { count: number } }).changes.count),
  ).toBe(0);
});

test('LiveNote_WhileTheTalkLoadsAndAfterItFailed_ShouldNotBeThere', async ({ mount, page }) => {
  await serve(page);
  const held = gate();
  let fails = true;
  await page.route(`**${listPath}/${newest.id}`, async (request) => {
    await held.opened;
    await request.fulfill(fails ? { status: 500 } : { json: talk });
  });
  await mount(<AppRoutes />, route);
  // The page's statuses, by their words: the CSV button's, empty, and what else is there.
  const statuses = page.getByRole('status');

  await expect(page.getByTestId(IDS.loading)).toBeVisible();
  await expect(statuses).toHaveText(['', 'Loading…']);

  held.release();
  await expect(page.getByTestId(IDS.failed)).toBeVisible();
  await expect(statuses).toHaveText(['']);

  // With the talk there, the note's status is too, so it can be counted.
  fails = false;
  await page.getByTestId(IDS.retry).click();
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await expect(statuses).toHaveText(['', '']);
});

test('LiveNote_WhenNotLive_ShouldSayNothing', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  await mount(
    <div className="grid gap-4">
      <LiveNote live={false} />
      <p data-testid="after">After</p>
    </div>,
  );

  await page.clock.runFor(100);

  await expect(page.getByRole('status')).toBeEmpty();
  await expect(page.getByTestId(IDS.liveNote)).toHaveCount(0);
  // Nothing of it takes a row, so there is no gap above what follows.
  await expect(page.getByRole('status')).toHaveCSS('position', 'absolute');
});

for (const width of [720, 360]) {
  test(`screenshot: LiveNote at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 600 });

    const note = await mount(
      <div className="p-3">
        <LiveNote live />
      </div>,
    );

    await expect(page.getByTestId(IDS.liveNote)).toBeVisible();
    await expect(note).toHaveScreenshot(`live-note-${width}.png`);
  });
}
