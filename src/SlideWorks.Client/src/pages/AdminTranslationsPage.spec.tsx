import { test, expect } from '@playwright/experimental-ct-react';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from '../admin/translations/testIds';
import { ADMIN_SPEECH_TEST_IDS as SPEECH } from '../admin/speech/testIds';
import { AdminTranslationsApplyProbe } from '../test-support/AdminTranslationsApplyProbe';
import { adminSpeech } from '../test-support/fixtures/adminSpeech';
import { translationLog } from '../test-support/fixtures/translationLog';
import {
  adminTranslations,
  adminTranslationsTry,
  noModels,
} from '../test-support/fixtures/adminTranslations';
import { me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { AdminTranslationsPage } from './AdminTranslationsPage';

const route = { hooksConfig: { route: '/admin/translations' } };
const admin = { ...me, isAdmin: true, pendingRequests: 1 };
const VIEW = '/api/admin/translations';

test('admin translations page loads the view and shows four tabs', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin } });
  let reads = 0;
  await page.route(`**${VIEW}`, (call) => {
    reads += 1;
    return call.fulfill({ json: adminTranslations });
  });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByRole('heading', { name: 'Translations' })).toBeVisible();
  await expect(page.getByText('Which model translates which languages.')).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText([
    'Models and pairs',
    'Try it',
    'Speech to text',
    'Translation log',
  ]);
  await expect(page.getByTestId(IDS.tabModels)).toHaveAttribute('aria-selected', 'true');
  for (const id of [IDS.modelCards, IDS.defaultPicker, IDS.pairsTable, IDS.pairMap]) {
    await expect(page.getByTestId(id)).toBeAttached();
  }
  await expect(page.getByTestId(IDS.loading)).toHaveCount(0);
  await expect(page.getByTestId(IDS.tryTab)).toHaveCount(0);

  await page.getByTestId(IDS.tabTry).click();
  await expect(page.getByTestId(IDS.tabTry)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId(IDS.tryTab)).toBeAttached();
  await expect(page.getByTestId(IDS.modelCards)).toHaveCount(0);
  expect(reads).toBe(1);
});

test('the tab row moves with the arrow keys', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: adminTranslations } });
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.tabModels).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId(IDS.tabTry)).toBeFocused();
  await expect(page.getByTestId(IDS.tabTry)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId(IDS.tabLog)).toBeFocused();
  await expect(page.getByTestId(IDS.logPanel)).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId(IDS.tabSpeech)).toBeFocused();
  await expect(page.getByTestId(IDS.speechPanel)).toBeVisible();
});

test('AdminTranslationsPage_WhenTabParamIsLog_ShouldOpenLogTab', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: admin },
    [VIEW]: { json: adminTranslations },
    '/api/admin/translation-log': { json: translationLog() },
  });
  await mount(<AdminTranslationsPage />, { hooksConfig: { route: '/admin/translations?tab=log' } });

  await expect(page.getByTestId(IDS.tabLog)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId(IDS.logPanel)).toBeVisible();
  await expect(page.getByTestId(IDS.modelCards)).toHaveCount(0);
});

test('AdminTranslationsPage_WhenTabParamUnknown_ShouldOpenModels', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: adminTranslations } });
  await mount(<AdminTranslationsPage />, {
    hooksConfig: { route: '/admin/translations?tab=nope' },
  });

  await expect(page.getByTestId(IDS.tabModels)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId(IDS.modelCards)).toBeAttached();
  await expect(page.getByTestId(IDS.logPanel)).toHaveCount(0);
});

test('admin translations page shows Admins only on 403', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [VIEW]: { status: 403, json: { error: 'Admins only' } },
  });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
  await expect(page.getByTestId(IDS.failed)).toHaveText('Admins only');
  await expect(page.getByRole('tab')).toHaveCount(0);
});

test("a view that can't be read says Can't reach SlideWorks", async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: 'network-down' });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByRole('heading', { name: 'Translations' })).toBeVisible();
  await expect(page.getByTestId(IDS.failed)).toHaveText("Can't reach SlideWorks");
});

test('admin translations page shows no-models state', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: noModels } });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.noModels)).toHaveText(
    'No translation models are set up on this server.' +
      'Add an OpenRouter model here, or add self-hosted models under Translation:Models in the server config. Until then nothing is translated.' +
      'Add OpenRouter model',
  );
  await expect(page.getByRole('tab')).toHaveCount(4);
  await expect(page.getByTestId(IDS.modelCards)).toHaveCount(0);
  await expect(page.getByTestId(IDS.pairsTable)).toHaveCount(0);
});

test('the Speech to text tab mounts its panel', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: admin },
    [VIEW]: { json: adminTranslations },
    '/api/admin/speech': { json: adminSpeech() },
  });
  await mount(<AdminTranslationsPage />, route);

  await page.getByRole('tab', { name: 'Speech to text' }).click();

  await expect(page.getByTestId(IDS.speechPanel)).toBeVisible();
  await expect(page.getByTestId(SPEECH.panel)).toBeAttached();
  await expect(page.getByRole('tabpanel')).toHaveAccessibleName('Speech to text');
});

test('apply replaces the view and resolves null on 200', async ({ mount, page }) => {
  const changed = { ...adminTranslations, defaultModelId: 'translategemma-4b' };
  const puts: unknown[] = [];
  await stubApi(page, { [VIEW]: { json: adminTranslations } });
  await page.route(`**${VIEW}/default`, (call) => {
    puts.push({ method: call.request().method(), body: call.request().postDataJSON() });
    return call.fulfill({ json: changed });
  });
  await mount(<AdminTranslationsApplyProbe modelId="translategemma-4b" />);
  await expect(page.getByTestId('probe-default')).toHaveText('hy-mt2-1.8b');

  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByTestId('probe-resolved')).toHaveText('null');
  await expect(page.getByTestId('probe-default')).toHaveText('translategemma-4b');
  expect(puts).toEqual([{ method: 'PUT', body: { modelId: 'translategemma-4b' } }]);
});

test('apply resolves the ApiError message on 409', async ({ mount, page }) => {
  const message = 'English ↔ Thai already has a row. Change its model in the table.';
  await stubApi(page, {
    [VIEW]: { json: adminTranslations },
    [`${VIEW}/default`]: { status: 409, json: { error: message } },
  });
  await mount(<AdminTranslationsApplyProbe modelId="translategemma-4b" />);
  await expect(page.getByTestId('probe-default')).toHaveText('hy-mt2-1.8b');

  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByTestId('probe-resolved')).toHaveText(message);
  await expect(page.getByTestId('probe-default')).toHaveText('hy-mt2-1.8b');
});

test("apply resolves Can't reach SlideWorks when the call gets no answer", async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    [VIEW]: { json: adminTranslations },
    [`${VIEW}/default`]: 'network-down',
  });
  await mount(<AdminTranslationsApplyProbe modelId="translategemma-4b" />);
  await expect(page.getByTestId('probe-default')).toHaveText('hy-mt2-1.8b');

  await page.getByRole('button', { name: 'Apply' }).click();

  await expect(page.getByTestId('probe-resolved')).toHaveText("Can't reach SlideWorks");
  await expect(page.getByTestId('probe-default')).toHaveText('hy-mt2-1.8b');
});

test('a route that names no model shows what failed instead of a blank page', async ({
  mount,
  page,
}) => {
  const broken = {
    ...adminTranslations,
    routes: adminTranslations.routes.map((cell, at) =>
      at === 0 ? { ...cell, modelId: 'gone-model', kind: 'override' as const } : cell,
    ),
  };
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: broken } });
  await mount(<AdminTranslationsPage />, route);

  await expect(page.getByTestId(IDS.partError)).toContainText('names no configured model');
  await expect(page.getByTestId(IDS.tabModels)).toBeVisible();
});

test('screenshot: admin translations page shell', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: adminTranslations } });
  await mount(<AdminTranslationsPage />, route);
  await expect(page.getByRole('link', { name: 'People (1 waiting)' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(4);

  await expect(page.getByTestId(IDS.page)).toHaveScreenshot('admin-translations-page.png');
});

test('Earlier tries stay for the visit when the tab changes', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin } });
  await page.route(`**${VIEW}`, (call) => call.fulfill({ json: adminTranslations }));
  await page.route(`**${VIEW}/try`, (call) => call.fulfill({ json: adminTranslationsTry }));
  await mount(<AdminTranslationsPage />, route);

  await page.getByTestId(IDS.tabTry).click();
  await page.getByTestId(IDS.tryText).fill('Hello');
  await page.getByTestId(IDS.tryTranslate).click();
  await expect(page.getByTestId(IDS.tryResultText)).toBeVisible();
  await page.getByTestId(IDS.tryTranslate).click();
  await page.getByTestId(IDS.tabModels).click();
  await expect(page.getByTestId(IDS.tryTab)).toBeHidden();
  await page.getByTestId(IDS.tabTry).click();

  await expect(page.getByRole('table', { name: 'Earlier tries' })).toBeVisible();
});
