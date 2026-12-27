import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from '../admin/translations/testIds';
import { adminTranslations } from '../test-support/fixtures/adminTranslations';
import { me } from '../test-support/fixtures/screens';
import { translationLog } from '../test-support/fixtures/translationLog';
import {
  PHONE,
  SMALL_PHONE,
  expectDialogFits,
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
} from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { AdminTranslationsPage } from './AdminTranslationsPage';

test.use(PHONE);

const admin = { ...me, isAdmin: true, pendingRequests: 1 };
const VIEW = '/api/admin/translations';
const ADDRESS = `http://translategemma-inference-server.internal.example.com:8080/${'v'.repeat(60)}`;

const serve = (page: Page, view = adminTranslations) =>
  stubApi(page, {
    '/api/me': { json: admin },
    [VIEW]: { json: view },
    '/api/admin/translation-log': { json: translationLog() },
  });

// With the gutter the app's shell gives a page.
const framed = (
  <div className="px-4">
    <AdminTranslationsPage />
  </div>
);
const at = (tab = '') => ({ hooksConfig: { route: `/admin/translations${tab}` } });

for (const width of [360, 320]) {
  test(`AdminTranslations_WhenAModelAddressIsLong_ShouldFitThePhone ${width}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await serve(page, {
      ...adminTranslations,
      models: adminTranslations.models.map((model) => ({ ...model, endpoint: ADDRESS })),
    });
    await mount(framed, at());
    const address = page.getByTestId(IDS.modelEndpoint).first();
    await expect(address).toHaveText(ADDRESS);
    await fontsLoaded(page);

    await expectNoSidewaysScroll(page);
    const box = (await address.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}

for (const [size, phone, text] of [
  ['360x740', PHONE, 100],
  ['320x568', SMALL_PHONE, 100],
  ['360x740 at 200% text', PHONE, 200],
] as const) {
  test(`AddOpenRouterModel_OnAPhone_ShouldFitAndShowItsButtons ${size}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(phone.viewport);
    await serve(page);
    await page.route(`**${VIEW}/models`, (call) =>
      call.fulfill({ status: 400, json: { error: 'Pick at least one language.' } }),
    );
    await mount(framed, at());
    await page.addStyleTag({ content: `html { font-size: ${text}% }` });
    await page.getByTestId(IDS.openRouterAdd).click();
    const dialog = page.getByTestId(IDS.openRouterDialog);
    const save = page.getByTestId(IDS.openRouterSave);
    await fontsLoaded(page);

    await expectDialogFits(dialog, save);
    await expectUncovered(save);
    await expectUncovered(page.getByTestId(IDS.openRouterCancel));
    await expectTouchSize(save);
    const timeout = (await page.getByTestId(IDS.openRouterTimeout).boundingBox())!;
    const parallel = (await page.getByTestId(IDS.openRouterParallel).boundingBox())!;
    expect(parallel.y).toBeGreaterThanOrEqual(timeout.y + timeout.height);
    // One scroll: the dialog itself has nothing more to show.
    expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);

    await save.click();
    const error = page.getByTestId(IDS.openRouterError);
    await expect(error).toBeFocused();
    await expectUncovered(error);
    await expectUncovered(save);
  });
}

for (const width of [360, 320]) {
  test(`AdminTranslations_OnAPhone_ShouldKeepItsTabsOnOneRow ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 740 });
    await serve(page);
    await mount(framed, at('?tab=log'));
    const log = page.getByTestId(IDS.tabLog);
    await expect(log).toHaveAttribute('aria-selected', 'true');
    await fontsLoaded(page);

    await expect(log).toBeInViewport({ ratio: 1 });
    const tabs = await page.getByRole('tablist', { name: 'Translations' }).getByRole('tab').all();
    const boxes = await Promise.all(tabs.map(async (tab) => (await tab.boundingBox())!));
    expect(new Set(boxes.map((box) => box.y)).size).toBe(1);
    for (const tab of tabs) await expectTouchSize(tab);

    await page.getByTestId(IDS.tabModels).click();
    await expect(page.getByTestId(IDS.tabModels)).toBeInViewport({ ratio: 1 });
  });
}
