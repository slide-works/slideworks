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

test('map draws one cell per pair both ways', async ({ mount, page }) => {
  await mount(map(adminTranslations));
  const n = adminTranslations.languages.length;

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveCount(n * (n - 1));
  await expect(page.getByRole('img', { name: /^English ↔ Thai: / })).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^Thai ↔ English: / })).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^English ↔ English/ })).toHaveCount(0);
});

test('cell tooltip names the model', async ({ mount, page }) => {
  await mount(map(defaultDown));

  const cells = page.getByRole('img', { name: 'English ↔ Thai: TranslateGemma 4B', exact: true });
  await expect(cells).toHaveCount(1);
  await expect(
    page.getByRole('img', { name: 'Thai ↔ English: TranslateGemma 4B', exact: true }),
  ).toHaveCount(1);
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

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveCount(6);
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

test('screenshot: every pair map', async ({ mount, page }) => {
  await mount(map(defaultDown));

  await expect(page.getByTestId(IDS.pairMap)).toHaveScreenshot('every-pair-map.png');
});
