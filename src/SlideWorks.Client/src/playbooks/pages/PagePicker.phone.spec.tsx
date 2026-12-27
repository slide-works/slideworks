import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { pageEditor, pages } from '../../test-support/fixtures/pages';
import { PHONE, SIDEWAYS, SMALL_PHONE, fontsLoaded } from '../../test-support/phone';
import { inside, openRoute } from '../../test-support/phoneRoutes';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PagePicker } from './PagePicker';
import { PICKER_TEST_IDS } from './picker/testIds';
import { PAGES_TEST_IDS } from './testIds';

test.use(PHONE);

for (const width of [360, 320]) {
  test(`the page picker and its Add button fit a ${width} px screen`, async ({ mount, page }) => {
    await openRoute(mount, page, `/playbooks/${playbookEditor.id}`, width);
    await page.getByRole('button', { name: /add a page/i }).click();
    const picker = page.getByTestId(PAGES_TEST_IDS.picker);

    await expect(picker).toBeVisible();
    expect(
      await picker.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
    ).toBeLessThanOrEqual(0);
    await inside(page.getByTestId(PICKER_TEST_IDS.add), width);
  });
}

for (const [size, phone] of [
  ['360x740', PHONE],
  ['320x568', SMALL_PHONE],
  ['740x360', SIDEWAYS],
] as const) {
  test.describe(size, () => {
    test.use(phone);

    for (const anchoring of [true, false]) {
      test(`PagePicker_WhenASecondPageBelowALongOneIsChosen_ShouldKeepItsRowOnScreen ${size}, scroll anchoring ${anchoring ? 'on' : 'off'}`, async ({
        mount,
        page,
      }) => {
        const many = Array.from({ length: 12 }, (_, i) => ({
          ...pages.pages[0],
          id: `pg_${i}`,
          name: `Page ${i}`,
        }));
        await stubPagesApi(page, {
          list: { json: { pages: many, nextCursor: null } },
          get: { json: { ...pageEditor, text: 'One line of the prompt.\n'.repeat(60) } },
        });
        await mount(
          <PagePicker
            open
            playbookName="Sprint review"
            inPlaybook={[]}
            onPick={() => {}}
            onClose={() => {}}
          />,
        );
        if (!anchoring)
          await page.addStyleTag({ content: '* { overflow-anchor: none !important }' });
        const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
        const text = dialog.getByTestId(PICKER_TEST_IDS.previewText);
        const first = dialog.getByTestId(PICKER_TEST_IDS.row('pg_0'));
        const second = dialog.getByTestId(PICKER_TEST_IDS.row('pg_1'));
        await first.click();
        await expect(text).toBeVisible();
        await fontsLoaded(page);
        // Past the first page's text, as a finger would, then a tap where the row is: a click would scroll it first.
        await second.evaluate((row) => row.scrollIntoView({ block: 'center' }));
        const at = (await second.boundingBox())!;
        await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
        await expect(second.getByRole('radio')).toBeChecked();
        await expect(text).toBeVisible();

        const search = (await dialog.getByTestId(PICKER_TEST_IDS.search).boundingBox())!;
        const foot = (await dialog.locator('footer').boundingBox())!;
        const row = (await second.boundingBox())!;
        expect(row.y).toBeGreaterThanOrEqual(search.y + search.height);
        expect(row.y + row.height).toBeLessThanOrEqual(foot.y + 1);
      });
    }
  });
}
