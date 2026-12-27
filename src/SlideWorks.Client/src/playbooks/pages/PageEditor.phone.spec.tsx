import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { pageEditor } from '../../test-support/fixtures/pages';
import { me } from '../../test-support/fixtures/screens';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
} from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PAGE_EDITOR_TEST_IDS as IDS } from './editor/testIds';
import type { PageEditorView } from './types';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const route = { hooksConfig: { route: `/playbooks/pages/${own.id}` } };

// The whole app, so that the sticky header takes its room from the screen too.
async function stub(page: Page) {
  await stubApi(page, { '/api/me': { json: me } });
  await stubPagesApi(page, {
    get: { json: own },
    save: { json: { ...own, purpose: `${own.purpose}!`, revision: own.revision + 1 } },
  });
}

const box = async (locator: Locator) => (await locator.boundingBox())!;

// What is between the app's header and the bar can be seen.
async function expectFieldClear(page: Page, field: Locator) {
  const header = await box(page.locator('[data-app-header]'));
  const bar = await box(page.getByTestId('unsaved-bar'));
  const { y, height } = await box(field);
  expect(y, 'under the header').toBeGreaterThanOrEqual(header.y + header.height - 0.5);
  expect(y + height, 'under the bar').toBeLessThanOrEqual(bar.y + 0.5);
}

const SIZES = [
  { name: '360×740', use: PHONE },
  { name: '320×568', use: SMALL_PHONE },
  { name: '740×360', use: SIDEWAYS },
];

for (const size of SIZES) {
  test.describe(`PageEditor at ${size.name}`, () => {
    test.use(size.use);

    test('PageEditor_OnAPhone_ShouldKeepSaveInViewWhileThereAreChanges', async ({
      mount,
      page,
    }) => {
      await stub(page);
      await mount(<AppRoutes />, route);
      await fontsLoaded(page);
      const bar = page.getByTestId('unsaved-bar');
      const save = bar.getByRole('button', { name: 'Save' });
      await expect(page.getByTestId(IDS.form)).toBeVisible();
      await expect(bar).toHaveCount(0);
      await expectTouchSize(page.getByRole('link', { name: '← Pages' }));

      // The first letter brings the bar, over a field that was at the foot of the screen.
      const purpose = page.getByLabel('What it is for');
      await purpose.evaluate((element) => element.scrollIntoView({ block: 'end' }));
      await purpose.evaluate((element) => (element as HTMLElement).focus({ preventScroll: true }));
      await purpose.press('End');
      await page.keyboard.type('!');
      await expect(bar).toContainText('Unsaved changes');
      // The page moves once the bar is there.
      await expect(() => expectFieldClear(page, purpose)).toPass();

      await expect(save).toBeInViewport({ ratio: 1 });
      await expectTouchSize(save);
      await expectNoSidewaysScroll(page);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(save).toBeInViewport({ ratio: 1 });
      // The last thing on the page scrolls clear of the bar.
      const last = await box(page.getByTestId('page-editor-about'));
      expect(last.y + last.height).toBeLessThanOrEqual((await box(bar)).y + 0.5);

      await save.click();
      await expect(bar).toHaveCount(0);
    });
  });
}

test.describe('PageEditor text', () => {
  test.use(PHONE);

  test('PageText_WhenItIsLong_ShouldGrowWithIt', async ({ mount, page }) => {
    await stub(page);
    await mount(<AppRoutes />, route);
    await fontsLoaded(page);
    const text = page.getByTestId(IDS.text);
    const height = async () => (await box(text)).height;
    const scrolls = () =>
      text.evaluate((element) => element.scrollHeight > element.clientHeight + 1);

    await text.fill('One line');
    expect(await height()).toBeCloseTo(192, 0);

    await text.fill(Array.from({ length: 18 }, (_, i) => `Step ${i + 1}`).join('\n'));
    expect(await height()).toBeGreaterThan(300);
    expect(await height()).toBeLessThan(0.7 * 740);
    expect(await scrolls()).toBe(false);

    // One long word wraps in the box and in the copy that sizes it.
    await text.fill('x'.repeat(300));
    expect(await height()).toBeGreaterThan(192);
    expect(await scrolls()).toBe(false);
    await expectNoSidewaysScroll(page);

    await text.fill('Step\n'.repeat(80));
    expect(await height()).toBeCloseTo(0.7 * 740, 0);
    expect(await scrolls()).toBe(true);
  });
});
