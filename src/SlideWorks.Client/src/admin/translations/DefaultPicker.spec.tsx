import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import {
  adminTranslations,
  defaultDown,
  withOpenRouter,
} from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsView } from './types';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const API = '/api/admin/translations';
const GEMMA = 'translategemma-4b';

// Serves `view` on GET and answers PUT default with `answer`, returning the bodies it was sent.
async function serve(
  page: Page,
  view: AdminTranslationsView,
  answer: { status?: number; json: unknown } = { json: view },
) {
  const bodies: unknown[] = [];
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${API}/default`, (call) => {
    bodies.push(call.request().postDataJSON());
    return call.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await page.route(`**${API}`, (call) => call.fulfill({ json: view }));
  return bodies;
}

const picker = (page: Page) => page.getByTestId(IDS.defaultPicker);
const select = (page: Page) => page.getByTestId(IDS.defaultSelect);
const warning = (page: Page) => picker(page).getByTestId(IDS.defaultWarning);

// TranslateGemma lacks Cantonese, so as the default it leaves exactly that one missing.
// It is up here, so only the missing-languages line shows.
const gemmaDefault: AdminTranslationsView = {
  ...adminTranslations,
  models: adminTranslations.models.map((model) =>
    model.id === GEMMA ? { ...model, health: 'up', healthLabel: 'Reachable' } : model,
  ),
  defaultModelId: GEMMA,
  defaultMissing: ['yue'],
};

test('changing default saves, shows Saved and toast', async ({ mount, page }) => {
  const bodies = await serve(page, adminTranslations, { json: gemmaDefault });
  await mount(<AdminTranslationsPage />, route);

  await select(page).selectOption(GEMMA);

  await expect(page.getByTestId(IDS.defaultSaved)).toHaveText('Saved');
  await expect(page.getByRole('status')).toHaveText('Default saved. Applies to the next sentence.');
  expect(bodies).toEqual([{ modelId: GEMMA }]);
  await expect(select(page)).toHaveValue(GEMMA);
  await expect(select(page)).toBeFocused();
});

test('default warning names missing languages', async ({ mount, page }) => {
  await serve(page, gemmaDefault);
  await mount(<AdminTranslationsPage />, route);

  await expect(warning(page)).toHaveText(
    "TranslateGemma 4B has no Cantonese. Cantonese pairs without a row below won't be translated.",
  );
});

test('default warning joins several names', async ({ mount, page }) => {
  await serve(page, { ...gemmaDefault, defaultMissing: ['ja', 'th', 'yue'] });
  await mount(<AdminTranslationsPage />, route);

  await expect(warning(page)).toContainText('has no Japanese, Thai and Cantonese.');
});

test('default warning says it covers every language', async ({ mount, page }) => {
  await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await expect(warning(page)).toHaveText('Hy-MT2 1.8B covers every language in the catalogue.');
});

test('default down shows the default-down note', async ({ mount, page }) => {
  await serve(page, defaultDown);
  await mount(<AdminTranslationsPage />, route);

  const note = page.getByTestId(IDS.modelDownNote);
  await expect(note).toHaveText(
    'It is the default: pairs without a working override are not translated until it is back.',
  );
  await expect(page.getByTestId(IDS.modelCard).filter({ has: note })).toHaveCount(1);
  await expect(warning(page)).toHaveCount(1);
});

test('refused default shows server message', async ({ mount, page }) => {
  const message = "That model isn't in the server config.";
  await serve(page, adminTranslations, { status: 400, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  await select(page).selectOption(GEMMA);

  await expect(page.getByTestId(IDS.defaultError)).toHaveText(message);
  await expect(page.getByTestId(IDS.defaultSaved)).toHaveCount(0);
  await expect(page.getByRole('status')).not.toContainText('Default saved');
});

test('screenshot: default picker with warning', async ({ mount, page }) => {
  await serve(page, gemmaDefault);
  await mount(<AdminTranslationsPage />, route);
  await expect(warning(page)).toHaveCount(1);

  await expect(picker(page)).toHaveScreenshot('default-picker.png');
});

test('an OpenRouter model says so in the option text', async ({ mount, page }) => {
  await serve(page, withOpenRouter);
  await mount(<AdminTranslationsPage />, route);

  await expect(select(page).locator('option', { hasText: 'Gemini' })).toHaveText(
    'Gemini 2.5 Flash Lite · OpenRouter',
  );
  await expect(select(page).locator('option', { hasText: 'Hy-MT2' })).toHaveText('Hy-MT2 1.8B');
});
