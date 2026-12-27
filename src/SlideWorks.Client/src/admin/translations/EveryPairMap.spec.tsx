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
  const group = page.getByRole('group', { name: 'Every pair at a glance', exact: true });
  await expect(group.getByRole('button')).toHaveCount((n * (n - 1)) / 2);
  await expect(page.getByRole('button', { name: /^English ↔ Thai: / })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Thai ↔ English: / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^English ↔ English/ })).toHaveCount(0);
});

test('cell tooltip names the model', async ({ mount, page }) => {
  await mount(map(defaultDown));

  const cells = page.getByRole('button', {
    name: 'English ↔ Thai: TranslateGemma 4B',
    exact: true,
  });
  await expect(cells).toHaveCount(1);
  await expect(cells.first()).toHaveAttribute('title', 'English ↔ Thai: TranslateGemma 4B');
  await cells.first().focus();
  await expect(cells.first()).toBeFocused();
});

test('none cell says not translated', async ({ mount, page }) => {
  await mount(map(defaultDown));

  await expect(
    page.getByRole('button', { name: 'English ↔ Vietnamese: not translated', exact: true }),
  ).toHaveCount(1);
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('Not translated or model down');
});

test('map sizes to the language list', async ({ mount, page }) => {
  await mount(map(small));

  await expect(page.getByTestId(IDS.pairMapCell)).toHaveCount(3);
  await expect(
    page.getByRole('button', { name: 'English ↔ French: Hy-MT2 1.8B', exact: true }),
  ).toHaveCount(1);
});

test('override cell names its model', async ({ mount, page }) => {
  await mount(map(small));

  await expect(
    page.getByRole('button', { name: 'English ↔ Spanish: TranslateGemma 4B', exact: true }),
  ).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Spanish ↔ French: not translated', exact: true }),
  ).toHaveCount(1);
});

test('each model has its own colour, and an override is lettered', async ({ mount, page }) => {
  await mount(map(small));
  const cell = (pair: string) => page.getByRole('button', { name: new RegExp(`^${pair}: `) });

  await expect(cell('English ↔ Spanish')).toHaveText('T');
  await expect(cell('English ↔ Spanish')).toHaveClass(/bg-violet($| )/);
  await expect(cell('English ↔ French')).toHaveText('');
  await expect(cell('English ↔ French')).toHaveClass(/bg-accent-soft/);
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('TranslateGemma 4B, override');
  await expect(page.getByTestId(IDS.pairMapLegend)).toContainText('Hy-MT2 1.8B, default');
});

test('a pair on the fallback is outlined and in the legend', async ({ mount, page }) => {
  await mount(map(adminTranslations));

  await expect(page.getByRole('button', { name: /^English ↔ Japanese: / })).toHaveClass(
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

test('LanguageMap_WhenACellIsTapped_ShouldSayWhichModelTranslatesThePair', async ({
  mount,
  page,
}) => {
  await mount(map(small));
  const line = page.getByTestId(IDS.pairMap).locator('[aria-live="polite"]');
  await expect(line).toHaveText('');

  await page.getByRole('button', { name: /^English ↔ French: / }).click();
  await expect(line).toHaveText('English ↔ French: Hy-MT2 1.8B');
  await expect(line).toBeVisible();
  await page.getByRole('button', { name: /^Spanish ↔ French: / }).press('Enter');
  await expect(line).toHaveText('Spanish ↔ French: not translated');
});

test('LanguageMap_WithTheKeyboard_ShouldMoveWithTheArrows', async ({ mount, page }) => {
  await mount(map(small));
  const cell = (pair: string) => page.getByRole('button', { name: new RegExp(`^${pair}: `) });
  const press = async (key: string, pair: string) => {
    await page.keyboard.press(key);
    await expect(cell(pair)).toBeFocused();
  };

  // One Tab stop.
  await expect(page.locator('[data-map] button[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Tab');
  await expect(cell('English ↔ Spanish')).toBeFocused();
  await press('ArrowLeft', 'English ↔ Spanish');
  await press('ArrowUp', 'English ↔ Spanish');
  await press('ArrowDown', 'English ↔ Spanish');
  await press('ArrowRight', 'English ↔ French');
  await press('ArrowRight', 'English ↔ French');
  await press('ArrowDown', 'Spanish ↔ French');
  await press('ArrowLeft', 'Spanish ↔ French');
  await press('ArrowUp', 'English ↔ French');
  await press('Home', 'English ↔ Spanish');
  await press('End', 'English ↔ French');
  // Tab leaves the map, and coming back returns to the same cell.
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-map] button:focus')).toHaveCount(0);
  await press('Shift+Tab', 'English ↔ French');
});

test('LanguageMap_WhenFocusMovesOffScreen_ShouldScrollTheCellIntoView', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await mount(map(adminTranslations));

  await page.locator('[data-map] button[tabindex="0"]').focus();
  await page.keyboard.press('End');
  await expect(page.locator('[data-map] button:focus')).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Home');
  await expect(page.locator('[data-map] button:focus')).toBeInViewport({ ratio: 1 });
});
