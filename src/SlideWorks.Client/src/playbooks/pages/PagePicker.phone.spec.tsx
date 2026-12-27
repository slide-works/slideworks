import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { pageEditor, pages } from '../../test-support/fixtures/pages';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectUncovered,
  fontsLoaded,
} from '../../test-support/phone';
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

const twelve = Array.from({ length: 12 }, (_, i) => ({
  ...pages.pages[0],
  id: `pg_${i}`,
  name: `Page ${i}`,
}));
const picker = (
  <PagePicker
    open
    playbookName="Sprint review"
    inPlaybook={[]}
    onPick={() => {}}
    onClose={() => {}}
  />
);

test.describe('on the smallest phone', () => {
  test.use(SMALL_PHONE);

  test('PagePicker_WhenNothingIsChosenOnAPhone_ShouldSayToSelectAPage', async ({ mount, page }) => {
    await stubPagesApi(page, { list: { json: { pages: twelve, nextCursor: null } } });
    await mount(picker);
    const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
    const hint = dialog.getByText('Select a page to read it before you add it.');

    await expect(hint).toBeInViewport({ ratio: 1 });
    await dialog.getByTestId(PICKER_TEST_IDS.row('pg_0')).click();
    await expect(hint).toHaveCount(0);
  });

  for (const large of [false, true]) {
    test(`PagePicker_WhenAPageLowDownCannotBeRead_ShouldShowTheReason${large ? ' at 200% text' : ''}`, async ({
      mount,
      page,
    }) => {
      await stubPagesApi(page, {
        list: { json: { pages: twelve, nextCursor: null } },
        get: { status: 404, json: { error: 'not_found', message: 'Not found.' } },
      });
      await mount(picker);
      if (large) await page.addStyleTag({ content: 'html { font-size: 200% }' });
      const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
      const row = dialog.getByTestId(PICKER_TEST_IDS.row('pg_5'));
      await expect(row).toBeVisible();
      await fontsLoaded(page);
      // The row at the foot of what shows, so what comes under it is out of sight.
      await row.evaluate((el) => el.scrollIntoView({ block: 'end' }));
      const at = (await row.boundingBox())!;
      // At 200% a row is taller than what shows above the foot: tap near its top.
      if (large) await row.tap({ position: { x: 20, y: 10 } });
      else await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);

      const reason = dialog.getByRole('alert');
      await expect(reason).toHaveAttribute('data-testid', PICKER_TEST_IDS.previewError);
      if (!large) return expectUncovered(reason);
      // Too tall for the screen, maybe: as much of it as fits between the search box and the foot.
      await expect
        .poll(async () => {
          const search = (await dialog.getByTestId(PICKER_TEST_IDS.search).boundingBox())!;
          const foot = (await dialog.locator('footer').boundingBox())!;
          const box = (await reason.boundingBox())!;
          // The search box's bar is 0.75rem of padding and a line under it.
          const head = search.y + search.height + 25;
          const shown = Math.min(box.y + box.height, foot.y) - Math.max(box.y, head);
          return shown - Math.min(box.height, foot.y - head);
        })
        .toBeGreaterThanOrEqual(-2);
    });
  }

  test('PagePicker_WhenTheLoadErrorIsLong_ShouldNotWidenTheDialog', async ({ mount, page }) => {
    await stubPagesApi(page, {
      list: { status: 500, json: { error: 'failed', message: 'x'.repeat(200) } },
    });
    await mount(picker);
    const error = page.getByTestId(PICKER_TEST_IDS.loadError);
    await expect(error).toBeVisible();

    const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await error.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('on a sideways phone', () => {
  test.use(SIDEWAYS);

  test('PagePicker_WhenScrolledToTheListSideways_ShouldShowThreeRows', async ({ mount, page }) => {
    await stubPagesApi(page, { list: { json: { pages: twelve, nextCursor: null } } });
    await mount(picker);
    const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
    const list = dialog.getByTestId(PICKER_TEST_IDS.list);
    await expect(dialog.getByTestId(PICKER_TEST_IDS.row('pg_2'))).toBeAttached();
    await fontsLoaded(page);
    await list.evaluate((el) => el.scrollIntoView({ block: 'start' }));

    for (const id of ['pg_0', 'pg_1', 'pg_2'])
      await expectUncovered(dialog.getByTestId(PICKER_TEST_IDS.row(id)));
    await expect(dialog.getByTestId(PICKER_TEST_IDS.add)).toBeInViewport({ ratio: 1 });
  });

  test('PagePicker_WhenOpenedSideways_ShouldShowTwoRows', async ({ mount, page }) => {
    await stubPagesApi(page, { list: { json: { pages: twelve, nextCursor: null } } });
    await mount(picker);
    const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
    await expect(dialog.getByTestId(PICKER_TEST_IDS.row('pg_2'))).toBeAttached();
    await fontsLoaded(page);

    for (const id of ['pg_0', 'pg_1'])
      await expectUncovered(dialog.getByTestId(PICKER_TEST_IDS.row(id)));
    await expect(dialog.getByTestId(PICKER_TEST_IDS.add)).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((el) => el.scrollTop)).toBe(0);
  });
});
