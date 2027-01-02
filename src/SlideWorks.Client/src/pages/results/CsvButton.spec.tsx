import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { gate } from '../../test-support/gate';
import { CsvButton } from './CsvButton';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const path = '**/api/decks/d1/results/t1/csv';
const ended = { id: 't1', live: false };
const RUNNING = 'The talk is still running. Download its answers after it ends.';

const file = (disposition: string) => ({
  body: 'slide,type\r\n',
  contentType: 'text/csv; charset=utf-8',
  headers: { 'Content-Disposition': disposition },
});

// How often the file was asked for.
function askedOf(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/csv')) urls.push(request.url());
  });
  return urls;
}

test('CsvButton_WhenLive_ShouldBeOffAndSayWhy', async ({ mount, page }) => {
  const asked = askedOf(page);
  await mount(<CsvButton deckId="d1" talk={{ id: 't1', live: true }} />);

  const button = page.getByTestId(IDS.csv);
  await expect(button).toHaveText('Download CSV');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toHaveAccessibleDescription('Ready when the talk ends');
  await expect(page.getByTestId(IDS.csvReason)).toHaveText('Ready when the talk ends');
  // `force`: Playwright waits for an aria-disabled button, and a person can press it.
  await button.click({ force: true });
  await expect(button).toBeFocused();
  expect(asked).toEqual([]);
});

for (const [what, disposition, name] of [
  ['Plain', 'attachment; filename=ship-smaller-2026-12-17.csv', 'ship-smaller-2026-12-17.csv'],
  ['Quoted', 'attachment; filename="ship smaller.csv"', 'ship smaller.csv'],
  [
    'NotAscii',
    "attachment; filename=_-2026-12-17.csv; filename*=UTF-8''%E0%B8%87%E0%B8%B2%E0%B8%99-2026-12-17.csv",
    'งาน-2026-12-17.csv',
  ],
]) {
  test(`CsvButton_WhenTheNameIs${what}_ShouldSaveUnderIt`, async ({ mount, page }) => {
    await page.route(path, (route) => route.fulfill(file(disposition)));
    await mount(<CsvButton deckId="d1" talk={ended} />);
    const download = page.waitForEvent('download');

    await page.getByTestId(IDS.csv).click();

    expect((await download).suggestedFilename()).toBe(name);
    await expect(page.getByTestId(IDS.csvFailed)).toHaveCount(0);
  });
}

test('CsvButton_WhenRefused_ShouldShowTheServersWords', async ({ mount, page }) => {
  let refuses = true;
  await page.route(path, (route) =>
    refuses
      ? route.fulfill({ status: 409, json: { error: RUNNING } })
      : route.fulfill(file('attachment; filename=a.csv')),
  );
  await mount(<CsvButton deckId="d1" talk={ended} />);
  const button = page.getByTestId(IDS.csv);

  await button.click();

  await expect(page.getByTestId(IDS.csvFailed)).toHaveText(RUNNING);
  await expect(page.getByRole('alert')).toHaveText(RUNNING);
  await expect(button).toBeFocused();
  refuses = false;
  const download = page.waitForEvent('download');
  await button.click();
  await download;
  await expect(page.getByTestId(IDS.csvFailed)).toHaveCount(0);
});

test('CsvButton_WhenTheServerIsNotReached_ShouldSaySo', async ({ mount, page }) => {
  await page.route(path, (route) => route.abort('connectionrefused'));
  await mount(<CsvButton deckId="d1" talk={ended} />);

  await page.getByTestId(IDS.csv).click();

  await expect(page.getByTestId(IDS.csvFailed)).toHaveText(
    "Couldn't download the answers. Try again.",
  );
});

test('CsvButton_WhenPressedTwice_ShouldDownloadOnce', async ({ mount, page }) => {
  const asked = askedOf(page);
  const held = gate();
  await page.route(path, async (route) => {
    await held.opened;
    await route.fulfill(file('attachment; filename=a.csv'));
  });
  await mount(<CsvButton deckId="d1" talk={ended} />);
  let downloads = 0;
  page.on('download', () => downloads++);

  const button = page.getByTestId(IDS.csv);

  await button.click();
  await expect(page.getByRole('status')).toHaveText('Making the CSV…');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toBeFocused();
  // `force`: Playwright waits for an aria-disabled button, and a person can press it.
  await button.click({ force: true });
  const download = page.waitForEvent('download');
  held.release();
  await download;

  await expect(page.getByRole('status')).toBeEmpty();
  await expect(button).not.toHaveAttribute('aria-disabled');
  expect(asked).toHaveLength(1);
  expect(downloads).toBe(1);
});

for (const [what, status, error, url] of [
  ['SignedOut', 401, 'unauthorized', /\/signin\?returnTo=/],
  ['WaitingForApproval', 403, 'pending_approval', /\/pending$/],
] as const) {
  test(`CsvButton_When${what}_ShouldSendThePersonAway`, async ({ mount, page }) => {
    await page.route(path, (route) => route.fulfill({ status, json: { error } }));
    for (const away of ['**/signin?*', '**/pending'])
      await page.route(away, (route) =>
        route.fulfill({ contentType: 'text/html', body: 'Sent away' }),
      );
    await mount(<CsvButton deckId="d1" talk={ended} />);

    await page.getByTestId(IDS.csv).click();

    await expect(page).toHaveURL(url);
  });
}

for (const width of [720, 360]) {
  test(`screenshot: CsvButton at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 600 });
    await page.route(path, (route) => route.fulfill({ status: 409, json: { error: RUNNING } }));
    const buttons = await mount(
      <div className="grid gap-4 p-3">
        <CsvButton deckId="d1" talk={{ id: 't0', live: true }} />
        <CsvButton deckId="d1" talk={ended} />
      </div>,
    );

    await page.getByTestId(IDS.csv).last().click();

    await expect(page.getByTestId(IDS.csvFailed)).toHaveText(RUNNING);
    await expect(buttons).toHaveScreenshot(`csv-button-${width}.png`);
  });
}
