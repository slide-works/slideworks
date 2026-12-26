import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../../AppRoutes';
import { me } from '../../../../test-support/fixtures/screens';
import { translationLogTalk } from '../../../../test-support/fixtures/translationLogTalk';
import { LocationProbe } from '../../../../test-support/LocationProbe';
import { stubApi } from '../../../../test-support/stubApi';
import { TRANSLATION_LOG_TALK_TEST_IDS as IDS } from './testIds';

const talk = translationLogTalk();
const API = '/api/admin/translation-log';
const route = { hooksConfig: { route: `/admin/translations/log/${talk.runId}` } };

// Serves the talk and answers its clear POST with `answer`, returning the paths it was posted to.
async function serve(page: Page, answer: { status: number; json: unknown }) {
  const posted: string[] = [];
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 0 } } });
  await page.route(`**${API}/${talk.runId}/clear`, (call) => {
    posted.push(new URL(call.request().url()).pathname);
    return call.fulfill(answer);
  });
  await page.route(`**${API}/${talk.runId}`, (call) => call.fulfill({ json: talk }));
  return posted;
}

const mountPage = (mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) =>
  mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    route,
  );

test('ClearTalk_WhenConfirmed_ShouldPostAndGoToLogTab', async ({ mount, page }) => {
  const posted = await serve(page, { status: 200, json: { on: true, talks: [] } });
  await mountPage(mount);

  await page.getByTestId(IDS.clear).click();
  await expect(page.getByTestId(IDS.clearDialog)).toContainText(
    "Clear the text of this talk? Timings and models stay. This can't be undone.",
  );
  await expect(page.getByTestId(IDS.clearConfirm)).toHaveClass(/\bbtn-danger\b/);
  await page.getByTestId(IDS.clearConfirm).click();

  await expect(page.getByTestId('location')).toHaveText('/admin/translations?tab=log');
  expect(posted).toEqual([`${API}/${talk.runId}/clear`]);
});

test('ClearTalk_WhenCancelled_ShouldSendNothing', async ({ mount, page }) => {
  const posted = await serve(page, { status: 200, json: { on: true, talks: [] } });
  await mountPage(mount);

  await page.getByTestId(IDS.clear).click();
  await page.getByTestId(IDS.clearCancel).click();

  await expect(page.getByTestId(IDS.clearDialog)).toHaveCount(0);
  await expect(page.getByTestId('location')).toHaveText(`/admin/translations/log/${talk.runId}`);
  expect(posted).toEqual([]);
});

test('ClearTalk_WhenPostFails_ShouldShowServerMessage', async ({ mount, page }) => {
  await serve(page, { status: 404, json: { error: 'That talk has no log.' } });
  await mountPage(mount);

  await page.getByTestId(IDS.clear).click();
  await page.getByTestId(IDS.clearConfirm).click();

  await expect(page.getByTestId(IDS.clearError)).toHaveText('That talk has no log.');
  await expect(page.getByTestId('location')).toHaveText(`/admin/translations/log/${talk.runId}`);
});
