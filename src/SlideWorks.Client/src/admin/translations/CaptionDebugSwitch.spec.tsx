import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { adminTranslations } from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsView } from './types';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const API = '/api/admin/translations';

// Serves `view` on GET and answers PUT debug with `answer`, returning the bodies it was sent.
async function serve(
  page: Page,
  view: AdminTranslationsView,
  answer: { status?: number; json: unknown },
) {
  const bodies: unknown[] = [];
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${API}/debug`, (call) => {
    bodies.push(call.request().postDataJSON());
    return call.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await page.route(`**${API}`, (call) => call.fulfill({ json: view }));
  return bodies;
}

const toggle = (page: Page) => page.getByTestId(IDS.captionDebugToggle);

test('CaptionDebugSwitch_WhenTurnedOn_ShouldSaveAndShowItOn', async ({ mount, page }) => {
  const bodies = await serve(page, adminTranslations, {
    json: { ...adminTranslations, captionDebug: true },
  });
  await mount(<AdminTranslationsPage />, route);
  await expect(toggle(page)).not.toBeChecked();

  await toggle(page).click();

  await expect(toggle(page)).toBeChecked();
  await expect(page.getByRole('status')).toHaveText(
    'Caption debug on. Applies to the next sentence.',
  );
  expect(bodies).toEqual([{ on: true }]);
});

test('CaptionDebugSwitch_WhenRefused_ShouldStayOffAndShowTheServersWords', async ({
  mount,
  page,
}) => {
  await serve(page, adminTranslations, { status: 400, json: { error: 'Nope.' } });
  await mount(<AdminTranslationsPage />, route);

  await toggle(page).click();

  await expect(page.getByTestId(IDS.captionDebugError)).toHaveText('Nope.');
  await expect(toggle(page)).not.toBeChecked();
});
