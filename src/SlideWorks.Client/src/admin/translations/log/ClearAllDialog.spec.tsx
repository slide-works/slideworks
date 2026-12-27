import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../../pages/AdminTranslationsPage';
import { adminTranslations } from '../../../test-support/fixtures/adminTranslations';
import { me } from '../../../test-support/fixtures/screens';
import { translationLog } from '../../../test-support/fixtures/translationLog';
import { stubApi } from '../../../test-support/stubApi';
import { TRANSLATION_LOG_TEST_IDS as IDS } from './testIds';

const route = { hooksConfig: { route: '/admin/translations?tab=log' } };
const LIST = '/api/admin/translation-log';

// Serves the list and answers its clear POST with `answer`, returning the paths it was posted to.
async function serve(page: Page, answer: { status: number; json: unknown }) {
  const posted: string[] = [];
  await stubApi(page, {
    '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 0 } },
    '/api/admin/translations': { json: { ...adminTranslations, translationLog: true } },
  });
  await page.route(`**${LIST}/clear`, (call) => {
    posted.push(new URL(call.request().url()).pathname);
    return call.fulfill(answer);
  });
  await page.route(`**${LIST}`, (call) => call.fulfill({ json: translationLog() }));
  return posted;
}

test('ClearAll_WhenConfirmed_ShouldPostAndShowReturnedList', async ({ mount, page }) => {
  const posted = await serve(page, { status: 200, json: { on: true, talks: [] } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.clearAll).click();
  await expect(page.getByTestId(IDS.clearDialog)).toContainText(
    "Clear the text of every logged talk? Timings and models stay. This can't be undone.",
  );
  await expect(page.getByTestId(IDS.clearConfirm)).toHaveClass(/\bbtn-danger\b/);
  await page.getByTestId(IDS.clearConfirm).click();

  await expect(page.getByTestId(IDS.empty)).toHaveText('No talks logged yet.');
  await expect(page.getByTestId(IDS.clearDialog)).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText("Every talk's text cleared.");
  expect(posted).toEqual([`${LIST}/clear`]);
});

test('ClearAll_WhenCancelled_ShouldSendNothing', async ({ mount, page }) => {
  const posted = await serve(page, { status: 200, json: { on: true, talks: [] } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.clearAll).click();
  await page.getByTestId(IDS.clearCancel).click();

  await expect(page.getByTestId(IDS.clearDialog)).toHaveCount(0);
  await expect(page.getByTestId(IDS.row)).toHaveCount(2);
  expect(posted).toEqual([]);
});

test('ClearAll_WhenPostFails_ShouldShowServerMessage', async ({ mount, page }) => {
  await serve(page, { status: 500, json: { error: 'Could not clear.' } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.clearAll).click();
  await page.getByTestId(IDS.clearConfirm).click();

  await expect(page.getByTestId(IDS.clearError)).toHaveText('Could not clear.');
  await expect(page.getByTestId(IDS.clearDialog)).toBeVisible();
  await expect(page.getByTestId(IDS.row)).toHaveCount(2);
});
