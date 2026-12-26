import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { adminTranslations, withOpenRouter } from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsView } from './types';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const API = '/api/admin/translations';
const OR = 'or-gemini-2.5-flash-lite';
const BUSY = 'SlideWorks is busy with another change to the models. Try again in a moment.';

type Write = { method: string; url: string };

async function serve(
  page: Page,
  view: AdminTranslationsView,
  answer: { status?: number; json: unknown },
) {
  const writes: Write[] = [];
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${API}/**`, (call) => {
    writes.push({ method: call.request().method(), url: new URL(call.request().url()).pathname });
    return call.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await page.route(`**${API}`, (call) => call.fulfill({ json: view }));
  return writes;
}

const card = (page: Page, name: string) =>
  page.getByTestId(IDS.modelCard).filter({ hasText: name });

test('remove asks first and sends delete for that id', async ({ mount, page }) => {
  const writes = await serve(page, withOpenRouter, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await page.getByRole('button', { name: 'Remove Gemini 2.5 Flash Lite' }).click();
  expect(writes).toEqual([]);
  await expect(card(page, 'Gemini')).toContainText(
    'Remove Gemini 2.5 Flash Lite? Pairs on it go to the default.',
  );
  await expect(page.getByTestId(IDS.modelRemoveConfirm)).toHaveClass(/\bbtn-danger\b/);
  await page.getByTestId(IDS.modelRemoveConfirm).click();

  await expect(page.getByRole('status')).toHaveText('Removed Gemini 2.5 Flash Lite.');
  expect(writes).toEqual([{ method: 'DELETE', url: `${API}/models/${OR}` }]);
  await expect(page.getByTestId(IDS.modelCard)).toHaveCount(adminTranslations.models.length);
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();
});

test('cancelling the confirm sends nothing', async ({ mount, page }) => {
  const writes = await serve(page, withOpenRouter, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.modelRemove).click();
  await page.getByTestId(IDS.modelRemoveCancel).click();

  await expect(page.getByTestId(IDS.modelRemove)).toBeFocused();
  expect(writes).toEqual([]);
});

test('a refused remove shows the server text on the card', async ({ mount, page }) => {
  const message = 'Gemini 2.5 Flash Lite is the default model. Pick another default first.';
  await serve(page, withOpenRouter, { status: 409, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.modelRemove).click();
  await page.getByTestId(IDS.modelRemoveConfirm).click();

  await expect(card(page, 'Gemini').getByTestId(IDS.modelRemoveError)).toHaveText(message);
  await expect(card(page, 'Gemini').getByTestId(IDS.modelRemoveError)).toBeFocused();
  await expect(page.getByTestId(IDS.modelCard)).toHaveCount(withOpenRouter.models.length);
});

test('a busy server shows the busy text, not the code, on remove', async ({ mount, page }) => {
  await serve(page, withOpenRouter, { status: 503, json: { error: 'live_unavailable' } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.modelRemove).click();
  await page.getByTestId(IDS.modelRemoveConfirm).click();

  await expect(page.getByTestId(IDS.modelRemoveError)).toHaveText(BUSY);
});

test('remove is not offered on a self-hosted card', async ({ mount, page }) => {
  await serve(page, withOpenRouter, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  const cards = page.getByTestId(IDS.modelCard);
  await expect(cards).toHaveCount(withOpenRouter.models.length);
  for (const model of withOpenRouter.models) {
    await expect(card(page, model.displayName).getByTestId(IDS.modelRemove)).toHaveCount(
      model.adapter === 'openRouter' ? 1 : 0,
    );
  }
  await expect(page.getByTestId(IDS.modelRemove)).toHaveCount(
    withOpenRouter.models.filter((model) => model.adapter === 'openRouter').length,
  );
});

test('a confirm open on one card does not send for another', async ({ mount, page }) => {
  const two: AdminTranslationsView = {
    ...withOpenRouter,
    models: [
      ...withOpenRouter.models,
      { ...withOpenRouter.models[2], id: 'or-second', displayName: 'Second Model' },
    ],
  };
  const writes = await serve(page, two, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await page.getByRole('button', { name: 'Remove Second Model' }).click();
  await page.getByRole('button', { name: 'Remove Gemini 2.5 Flash Lite' }).click();
  await page.getByTestId(IDS.modelRemoveConfirm).first().click();

  expect(writes).toHaveLength(1);
  expect(writes[0].url).toMatch(/\/models\/or-/);
});

test('removing with no key focuses the disabled add button', async ({ mount, page }) => {
  const noKey = { ...withOpenRouter, openRouterKeySet: false };
  await serve(page, noKey, { json: { ...adminTranslations, openRouterKeySet: false } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.modelRemove).click();
  await page.getByTestId(IDS.modelRemoveConfirm).click();

  await expect(page.getByRole('status')).toHaveText('Removed Gemini 2.5 Flash Lite.');
  await expect(page.getByTestId(IDS.openRouterAdd)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();
});
