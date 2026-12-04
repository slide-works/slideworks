import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import { AddOpenRouterModel } from './AddOpenRouterModel';
import {
  adminTranslations,
  noModels,
  withOpenRouter,
} from '../../test-support/fixtures/adminTranslations';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsView } from './types';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const API = '/api/admin/translations';
const KEY_HINT = 'Set Translation__OpenRouter__ApiKey on the server to add OpenRouter models.';
const BUSY = 'SlideWorks is busy with another change to the models. Try again in a moment.';

type Write = { method: string; url: string; body: unknown };

async function serve(
  page: Page,
  view: AdminTranslationsView,
  answer: { status?: number; json: unknown } = { json: withOpenRouter },
) {
  const writes: Write[] = [];
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${API}/**`, (call) => {
    const request = call.request();
    writes.push({
      method: request.method(),
      url: new URL(request.url()).pathname,
      body: request.postDataJSON(),
    });
    return call.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await page.route(`**${API}`, (call) => call.fulfill({ json: view }));
  return writes;
}

const dialog = (page: Page) => page.getByTestId(IDS.openRouterDialog);

async function fill(page: Page) {
  await page.getByTestId(IDS.openRouterModel).fill('mistralai/mistral-small-3.2-24b-instruct');
  await page.getByTestId(IDS.openRouterName).fill('Mistral Small');
  await dialog(page).getByRole('checkbox', { name: 'Thai th' }).check();
  await dialog(page).getByRole('checkbox', { name: 'English en' }).check();
}

test('add button is disabled with a hint when the server has no key', async ({ mount, page }) => {
  await serve(page, { ...adminTranslations, openRouterKeySet: false });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.openRouterAdd)).toBeDisabled();
  await expect(page.getByTestId(IDS.openRouterAddHint)).toHaveText(KEY_HINT);
});

test('the form has its labels, defaults and note', async ({ mount, page }) => {
  await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.openRouterAddHint)).toHaveCount(0);
  await page.getByTestId(IDS.openRouterAdd).click();
  await expect(dialog(page)).toContainText('Add an OpenRouter model');
  await expect(dialog(page)).toContainText("Billed to this server's OpenRouter key.");
  await expect(page.getByTestId(IDS.openRouterModel)).toHaveAttribute(
    'placeholder',
    'google/gemini-2.5-flash-lite',
  );
  await expect(page.getByTestId(IDS.openRouterTimeout)).toHaveValue('3000');
  await expect(page.getByTestId(IDS.openRouterParallel)).toHaveValue('8');
  await expect(page.getByTestId(IDS.openRouterDenyData)).toBeChecked();
  await expect(page.getByTestId(IDS.openRouterReasoningOff)).toBeChecked();
  const languages = page.getByTestId(IDS.openRouterLanguage);
  await expect(languages).toHaveCount(adminTranslations.languages.length);
  for (const one of await languages.all()) {
    await expect(one.getByRole('checkbox')).not.toBeChecked();
  }
  await expect(dialog(page).getByText('Thai th')).toBeVisible();
  await expect(page.getByTestId(IDS.openRouterLeavesNote)).toHaveText(
    'Live speech in these languages leaves this server once a pair or the default uses this model.',
  );
});

test('add sends the typed model, name, ticked languages, numbers and both switches', async ({
  mount,
  page,
}) => {
  const writes = await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterTimeout).fill('2500');
  await page.getByTestId(IDS.openRouterParallel).fill('4');
  await page.getByTestId(IDS.openRouterReasoningOff).uncheck();
  await page.getByTestId(IDS.openRouterSave).click();

  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toEqual([
    {
      method: 'POST',
      url: `${API}/models`,
      body: {
        remoteModel: 'mistralai/mistral-small-3.2-24b-instruct',
        displayName: 'Mistral Small',
        // Catalogue order, not tick order (Thai was ticked first).
        languages: adminTranslations.languages
          .map((one) => one.code)
          .filter((code) => code === 'en' || code === 'th'),
        timeoutMs: 2500,
        parallel: 4,
        denyDataCollection: true,
        reasoningOff: false,
      },
    },
  ]);
});

test('empty or fractional numbers are sent as null', async ({ mount, page }) => {
  const writes = await serve(page, adminTranslations, { status: 400, json: { error: 'no' } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await page.getByTestId(IDS.openRouterTimeout).fill('');
  await page.getByTestId(IDS.openRouterParallel).fill('2.5');
  await page.getByTestId(IDS.openRouterSave).click();

  await expect(page.getByTestId(IDS.openRouterError)).toHaveText('no');
  expect(writes[0].body).toMatchObject({ timeoutMs: null, parallel: null });
});

test('add with nothing ticked sends an empty language list', async ({ mount, page }) => {
  const message = 'Pick at least two languages for this model.';
  const writes = await serve(page, adminTranslations, { status: 400, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await page.getByTestId(IDS.openRouterModel).fill('google/gemini-2.5-flash-lite');
  await page.getByTestId(IDS.openRouterName).fill('Gemini');
  await page.getByTestId(IDS.openRouterSave).click();

  expect(writes[0].body).toMatchObject({ languages: [] });
  await expect(page.getByTestId(IDS.openRouterError)).toHaveText(message);
});

test('a refused add keeps the typed values and focuses the error', async ({ mount, page }) => {
  const message = 'google/gemini-2.5-flash-lite is already added as Gemini.';
  await serve(page, adminTranslations, { status: 409, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterSave).click();

  const error = page.getByTestId(IDS.openRouterError);
  await expect(error).toHaveText(message);
  await expect(error).toBeFocused();
  await expect(page.getByTestId(IDS.openRouterModel)).toHaveValue(
    'mistralai/mistral-small-3.2-24b-instruct',
  );
  await expect(page.getByTestId(IDS.openRouterName)).toHaveValue('Mistral Small');
  await expect(dialog(page).getByRole('checkbox', { name: 'Thai th' })).toBeChecked();
  await expect(page.getByTestId(IDS.openRouterSave)).toBeEnabled();
});

test('a busy server shows the busy text, not the code, on add', async ({ mount, page }) => {
  await serve(page, adminTranslations, { status: 503, json: { error: 'live_unavailable' } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterSave).click();

  await expect(page.getByTestId(IDS.openRouterError)).toHaveText(BUSY);
  await expect(page.getByTestId(IDS.openRouterName)).toHaveValue('Mistral Small');
});

test('a saved add closes the dialog, toasts and focuses the add button', async ({
  mount,
  page,
}) => {
  await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterSave).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Added Mistral Small.');
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();
  await expect(page.getByTestId(IDS.modelCard)).toHaveCount(withOpenRouter.models.length);
});

test('cancel and escape close without a call', async ({ mount, page }) => {
  const writes = await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await page.getByTestId(IDS.openRouterCancel).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();

  await page.getByTestId(IDS.openRouterAdd).click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();
  expect(writes).toEqual([]);
});

test('a double click on Add model sends one request', async ({ mount, page }) => {
  const writes = await serve(page, adminTranslations);
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterSave).dblclick();

  await expect(dialog(page)).toHaveCount(0);
  expect(writes).toHaveLength(1);
});

test('a refreshed view that drops the key leaves an open dialog and its values', async ({
  mount,
  page,
}) => {
  const props = { apply: () => Promise.resolve(null), toast: () => undefined };
  const component = await mount(<AddOpenRouterModel view={adminTranslations} {...props} />);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await component.update(
    <AddOpenRouterModel view={{ ...adminTranslations, openRouterKeySet: false }} {...props} />,
  );

  await expect(page.getByTestId(IDS.openRouterAddHint)).toHaveText(KEY_HINT);
  await expect(dialog(page)).toBeVisible();
  await expect(page.getByTestId(IDS.openRouterName)).toHaveValue('Mistral Small');
  await expect(dialog(page).getByRole('checkbox', { name: 'Thai th' })).toBeChecked();
});

test('the add button with no key is focusable but does not open the dialog', async ({
  mount,
  page,
}) => {
  await serve(page, { ...adminTranslations, openRouterKeySet: false });
  await mount(<AdminTranslationsPage />, route);

  const add = page.getByTestId(IDS.openRouterAdd);
  await add.focus();
  await expect(add).toBeFocused();
  await add.click({ force: true });
  await expect(dialog(page)).toHaveCount(0);
});

test('adding the first model hands focus to the new add button', async ({ mount, page }) => {
  await serve(page, noModels);
  await mount(<AdminTranslationsPage />, route);
  await expect(page.getByTestId(IDS.modelCard)).toHaveCount(0);

  await page.getByTestId(IDS.openRouterAdd).click();
  await fill(page);
  await page.getByTestId(IDS.openRouterSave).click();

  await expect(page.getByTestId(IDS.modelCard)).toHaveCount(withOpenRouter.models.length);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.openRouterAdd)).toBeFocused();
});
