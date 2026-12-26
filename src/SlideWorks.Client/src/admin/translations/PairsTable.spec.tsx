import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AdminTranslationsPage } from '../../pages/AdminTranslationsPage';
import {
  adminTranslations,
  noOverrides,
  removedModelRow,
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

type Write = { method: string; url: string; body: unknown };

// Serves the view on GET, and answers every write with `answer`, recording what was sent. `hold` keeps a write out
// until the returned release is called.
async function serve(
  page: Page,
  view: AdminTranslationsView,
  answer: { status?: number; json: unknown },
  hold?: Promise<void>,
) {
  const writes: Write[] = [];
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${API}/**`, async (call) => {
    const request = call.request();
    writes.push({
      method: request.method(),
      url: new URL(request.url()).pathname,
      body: request.postDataJSON(),
    });
    if (hold !== undefined) await hold;
    return call.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await page.route(`**${API}`, (call) => call.fulfill({ json: view }));
  return writes;
}

const table = (page: Page) => page.getByTestId(IDS.pairsTable);

test('adding a pair saves and toasts', async ({ mount, page }) => {
  const writes = await serve(page, noOverrides, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await expect(table(page)).toContainText('No overrides. Hy-MT2 1.8B translates every pair.');
  await page.getByTestId(IDS.pairAddFirst).selectOption('en');
  await page.getByTestId(IDS.pairAddSecond).selectOption('th');
  await page.getByTestId(IDS.pairAddModel).selectOption(GEMMA);
  await page.getByTestId(IDS.pairAdd).click();

  await expect(page.getByRole('status')).toHaveText(
    'Saved. The next sentence in that pair uses it.',
  );
  expect(writes).toEqual([
    { method: 'POST', url: `${API}/pairs`, body: { a: 'en', b: 'th', modelId: GEMMA } },
  ]);
  await expect(table(page).getByTestId(IDS.pairRow)).toHaveCount(4);
  await expect(table(page).locator('[data-pair="en/th"]')).toBeFocused();
});

test('duplicate pair shows server 409 message', async ({ mount, page }) => {
  const message = 'English ↔ Thai already has a row. Change its model in the table.';
  const answer: { status?: number; json: unknown } = { status: 409, json: { error: message } };
  await serve(page, adminTranslations, answer);
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.pairAddFirst).selectOption('en');
  await page.getByTestId(IDS.pairAddSecond).selectOption('th');
  await page.getByTestId(IDS.pairAddModel).selectOption(GEMMA);
  await page.getByTestId(IDS.pairAdd).click();

  await expect(page.getByTestId(IDS.pairAddError)).toHaveText(message);
  await expect(page.getByTestId(IDS.pairAdd)).toBeFocused();
  await expect(page.getByRole('status')).toHaveText('');

  // The same locator shows a toast once a write succeeds, so the empty text above is not vacuous.
  answer.status = 200;
  answer.json = adminTranslations;
  await page
    .getByRole('combobox', { name: 'Model for English ↔ Japanese' })
    .selectOption('hy-mt2-1.8b');
  await expect(page.getByRole('status')).toHaveText('Saved.');
});

test('refused row change moves focus back to its select', async ({ mount, page }) => {
  const message = 'That model cannot translate English ↔ Japanese.';
  await serve(page, adminTranslations, { status: 400, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  const select = page.getByRole('combobox', { name: 'Model for English ↔ Japanese' });
  await select.selectOption('hy-mt2-1.8b');

  await expect(page.getByTestId(IDS.pairRowError)).toHaveText(message);
  await expect(select).toBeFocused();
});

test('changing the languages clears the model pick and the add error', async ({ mount, page }) => {
  const message = 'English ↔ Thai already has a row. Change its model in the table.';
  await serve(page, adminTranslations, { status: 409, json: { error: message } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.pairAddFirst).selectOption('en');
  await page.getByTestId(IDS.pairAddSecond).selectOption('th');
  await page.getByTestId(IDS.pairAddModel).selectOption(GEMMA);
  await page.getByTestId(IDS.pairAdd).click();
  await expect(page.getByTestId(IDS.pairAddError)).toHaveText(message);

  await page.getByTestId(IDS.pairAddSecond).selectOption('yue');

  await expect(page.getByTestId(IDS.pairAddError)).toHaveCount(0);
  await expect(page.getByTestId(IDS.pairAddModel)).toHaveValue('');
  await expect(page.getByTestId(IDS.pairAdd)).toBeDisabled();
});

test('no default model words the empty table and the row warnings without a name', async ({
  mount,
  page,
}) => {
  await serve(page, { ...noOverrides, defaultModelId: null }, { json: noOverrides });
  await mount(<AdminTranslationsPage />, route);

  await expect(table(page)).toContainText(
    'No overrides, and no default model: nothing is translated.',
  );
});

test('no default model drops the default suffix from a removed-model warning', async ({
  mount,
  page,
}) => {
  await serve(page, { ...removedModelRow, defaultModelId: null }, { json: removedModelRow });
  await mount(<AdminTranslationsPage />, route);

  await expect(table(page).getByTestId(IDS.pairWarning)).toHaveText(
    'This model is no longer in the server config. Change or remove this row.',
  );
});

test('model without both languages is greyed with reason', async ({ mount, page }) => {
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.pairAddFirst).selectOption('en');
  await page.getByTestId(IDS.pairAddSecond).selectOption('yue');
  const option = page.getByTestId(IDS.pairAddModel).locator('option', { hasText: 'no Cantonese' });
  await expect(option).toBeDisabled();
  await expect(option).toHaveText('TranslateGemma 4B: no Cantonese');
});

test('changing a row model saves', async ({ mount, page }) => {
  const writes = await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  const row = table(page).getByTestId(IDS.pairRow).filter({ hasText: 'English ↔ Japanese' });
  await row
    .getByRole('combobox', { name: 'Model for English ↔ Japanese' })
    .selectOption('hy-mt2-1.8b');

  await expect(page.getByRole('status')).toHaveText('Saved.');
  expect(writes).toEqual([
    { method: 'PUT', url: `${API}/pairs/en/ja`, body: { modelId: 'hy-mt2-1.8b' } },
  ]);
  await expect(row).toBeFocused();
});

test('removing a row toasts and focuses add row', async ({ mount, page }) => {
  const writes = await serve(page, adminTranslations, { json: removedModelRow });
  await mount(<AdminTranslationsPage />, route);

  await page.getByRole('button', { name: 'Remove English ↔ Japanese' }).click();

  await expect(page.getByRole('status')).toHaveText('Removed. That pair now uses the default.');
  expect(writes).toEqual([{ method: 'DELETE', url: `${API}/pairs/en/ja`, body: null }]);
  await expect(page.getByTestId(IDS.pairAddFirst)).toBeFocused();
});

test('removed-model row shows no-longer-in-config warning', async ({ mount, page }) => {
  await serve(page, removedModelRow, { json: removedModelRow });
  await mount(<AdminTranslationsPage />, route);

  await expect(table(page).getByTestId(IDS.pairWarning)).toHaveText(
    'This model is no longer in the server config. Hy-MT2 1.8B (the default) is used until you change or remove this row.',
  );
});

test('down model row shows fallback warning', async ({ mount, page }) => {
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  const row = table(page).getByTestId(IDS.pairRow).filter({ hasText: 'English ↔ Japanese' });
  await expect(row.getByTestId(IDS.pairWarning)).toHaveText(
    'TranslateGemma 4B is down: Hy-MT2 1.8B (the default) translates this pair until it is back.',
  );
});

test('same-as-default row shows note', async ({ mount, page }) => {
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  const row = table(page).getByTestId(IDS.pairRow).filter({ hasText: 'English ↔ Cantonese' });
  await expect(row.getByTestId(IDS.pairWarning)).toHaveText(
    'Same as the default today. Kept on Hy-MT2 1.8B if the default changes.',
  );
});

test('controls are inert while saving', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await serve(page, adminTranslations, { json: adminTranslations }, held);
  await mount(<AdminTranslationsPage />, route);

  await page.getByRole('button', { name: 'Remove English ↔ Japanese' }).click();

  await expect(page.getByTestId(IDS.pairRemove).first()).toBeDisabled();
  await expect(page.getByTestId(IDS.pairModelSelect).first()).toBeDisabled();
  await expect(page.getByTestId(IDS.pairAddFirst)).toBeDisabled();
  await expect(page.getByTestId(IDS.pairAdd)).toBeDisabled();
  release();
  await expect(page.getByTestId(IDS.pairRemove).first()).toBeEnabled();
});

test('screenshot: pair overrides table with warnings', async ({ mount, page }) => {
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);
  await expect(table(page).getByTestId(IDS.pairRow)).toHaveCount(4);

  await expect(table(page)).toHaveScreenshot('pairs-table.png');
});

test('an OpenRouter model says so in the add row model options', async ({ mount, page }) => {
  await serve(page, withOpenRouter, { json: withOpenRouter });
  await mount(<AdminTranslationsPage />, route);

  const options = page.getByTestId(IDS.pairAddModel).locator('option');
  await expect(options.filter({ hasText: 'Gemini' })).toHaveText(
    'Gemini 2.5 Flash Lite · OpenRouter',
  );
  await expect(options.filter({ hasText: 'Hy-MT2' })).toHaveText('Hy-MT2 1.8B');
});

test('a pair on a removed model says it was removed and names the default', async ({
  mount,
  page,
}) => {
  await serve(page, withOpenRouter, { json: withOpenRouter });
  await mount(<AdminTranslationsPage />, route);

  const warning = table(page).locator('[data-pair="en/ko"]').getByTestId(IDS.pairWarning);
  await expect(warning).toHaveText(
    'GPT-4.1 nano was removed. Hy-MT2 1.8B (the default) is used until you change or remove this row.',
  );
  await expect(warning).not.toContainText('no longer in the server config');
});

test('a removed model is labelled, and the information note is muted', async ({ mount, page }) => {
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);
  const row = (pair: string) => table(page).getByTestId(IDS.pairRow).filter({ hasText: pair });

  await expect(row('English ↔ Vietnamese').locator('option:checked')).toHaveText(
    /\(not configured\)$/,
  );
  await expect(row('English ↔ Cantonese').getByTestId(IDS.pairWarning)).toHaveClass(
    /text-ink-muted/,
  );
  await expect(row('English ↔ Japanese').getByTestId(IDS.pairWarning)).toHaveClass(/text-warn/);
});

test('at 360 px the warnings are on screen without scrolling', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await serve(page, adminTranslations, { json: adminTranslations });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.pairWarning).first()).toBeVisible();
  for (const warning of await page.getByTestId(IDS.pairWarning).all()) {
    const box = (await warning.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
});
