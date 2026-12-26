import { test, expect } from '@playwright/experimental-ct-react';
import {
  adminTranslations,
  defaultDown,
  noOverrides,
} from '../../test-support/fixtures/adminTranslations';
import { EveryPairMap } from './EveryPairMap';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsView } from './types';

const noop = () => Promise.resolve(null);
const map = (view: AdminTranslationsView) => (
  <EveryPairMap view={view} apply={noop} toast={() => undefined} />
);

// Three languages and three routes: an override, the default, and a pair nothing translates.
const small: AdminTranslationsView = {
  ...noOverrides,
  languages: noOverrides.languages.slice(0, 3),
  routes: [
    { a: 'en', b: 'es', modelId: 'translategemma-4b', kind: 'override', reason: 'ok' },
    { a: 'en', b: 'fr', modelId: 'hy-mt2-1.8b', kind: 'default', reason: 'ok' },
    { a: 'es', b: 'fr', modelId: null, kind: 'none', reason: 'noModel' },
  ],
};

test('map draws each pair once', async ({ mount, page }) => {
  await mount(map(adminTranslations));
  const n = adminTranslations.languages.length;

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveCount((n * (n - 1)) / 2);
  await expect(page.getByRole('img', { name: /^English ↔ Thai: / })).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^Thai ↔ English: / })).toHaveCount(0);
  await expect(page.getByRole('img', { name: /^English ↔ English/ })).toHaveCount(0);
});

test('cell tooltip names the model', async ({ mount, page }) => {
  await mount(map(defaultDown));

  const cells = page.getByRole('img', { name: 'English ↔ Thai: TranslateGemma 4B', exact: true });
  await expect(cells).toHaveCount(1);
  await expect(cells.first()).toHaveAttribute('title', 'English ↔ Thai: TranslateGemma 4B');
  await cells.first().focus();
  await expect(cells.first()).toBeFocused();
});

test('none cell says not translated', async ({ mount, page }) => {
  await mount(map(defaultDown));

  await expect(
    page.getByRole('img', { name: 'English ↔ Vietnamese: not translated', exact: true }),
  ).toHaveCount(1);
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('Not translated or model down');
});

test('map sizes to the language list', async ({ mount, page }) => {
  await mount(map(small));

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveCount(3);
  await expect(
    page.getByRole('img', { name: 'English ↔ French: Hy-MT2 1.8B', exact: true }),
  ).toHaveCount(1);
});

test('override cell names its model', async ({ mount, page }) => {
  await mount(map(small));

  await expect(
    page.getByRole('img', { name: 'English ↔ Spanish: TranslateGemma 4B', exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole('img', { name: 'Spanish ↔ French: not translated', exact: true }),
  ).toHaveCount(1);
});

test('each model has its own colour, and an override is lettered', async ({ mount, page }) => {
  await mount(map(small));
  const cell = (pair: string) => page.getByRole('img', { name: new RegExp(`^${pair}: `) });

  await expect(cell('English ↔ Spanish')).toHaveText('T');
  await expect(cell('English ↔ Spanish')).toHaveClass(/bg-violet($| )/);
  await expect(cell('English ↔ French')).toHaveText('');
  await expect(cell('English ↔ French')).toHaveClass(/bg-accent-soft/);
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('TranslateGemma 4B, override');
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('Hy-MT2 1.8B, default');
});

test('a pair on the fallback is outlined and in the legend', async ({ mount, page }) => {
  await mount(map(adminTranslations));

  await expect(page.getByRole('img', { name: /^English ↔ Japanese: / })).toHaveClass(
    /outline-warn/,
  );
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText(
    'Row’s model missing or down, default used',
  );
});

test('rows are named, and every column is as wide as the next', async ({ mount, page }) => {
  await mount(map(adminTranslations));
  const section = page.getByTestId(IDS.pairMap);

  await expect(section.getByText('Chinese (Traditional)', { exact: true })).toBeVisible();
  const widths = await Promise.all(
    ['en', 'SC', 'TC'].map(
      async (code) => (await section.getByText(code, { exact: true }).boundingBox())!.width,
    ),
  );
  expect(new Set(widths).size).toBe(1);
});

test('screenshot: every pair map', async ({ mount, page }) => {
  await mount(map(defaultDown));

  await expect(page.getByTestId(IDS.pairMap)).toHaveScreenshot('every-pair-map.png');
});

test('the legend carries the letters, and no two models share one', async ({ mount, page }) => {
  const [hy, gemma] = small.models;
  const names = ['Gemma 3', 'Gemma 4', 'Gemini 2.5 Flash'];
  const view: AdminTranslationsView = {
    ...small,
    models: names.map((displayName, at) => ({
      ...(at === 0 ? hy : gemma),
      id: `m${at}`,
      displayName,
    })),
    routes: [
      { a: 'en', b: 'es', modelId: 'm0', kind: 'override', reason: 'ok' },
      { a: 'en', b: 'fr', modelId: 'm1', kind: 'override', reason: 'ok' },
      { a: 'es', b: 'fr', modelId: 'm2', kind: 'override', reason: 'ok' },
    ],
  };
  await mount(map(view));

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveText(['G', 'Ge', 'Gm']);
  await expect(page.getByTestId(IDS.pairMapLegend).locator('span')).toHaveText([
    'G',
    'Ge',
    'Gm',
    '',
  ]);
});
