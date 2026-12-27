import { expect, test } from '@playwright/experimental-ct-react';
import { pages } from '../../../test-support/fixtures/pages';
import { PageRow } from './PageRow';
import { PAGES_LIST_TEST_IDS as IDS } from './testIds';

const row = pages.pages[0];

test('draws the page text as text, never as markup', async ({ mount, page }) => {
  const hostile = { ...row, name: '<b>Bold</b>', purpose: '<img src=x onerror=alert(1)>' };
  await mount(
    <table>
      <tbody>
        <PageRow row={hostile} kind="public" duplicating={false} onDuplicate={() => {}} />
      </tbody>
    </table>,
  );
  await expect(page.getByTestId(IDS.rowName)).toHaveText('<b>Bold</b>');
  await expect(page.locator('b, img')).toHaveCount(0);
});

test('disables Duplicate while a copy is being made', async ({ mount, page }) => {
  await mount(
    <table>
      <tbody>
        <PageRow row={row} kind="public" duplicating onDuplicate={() => {}} />
      </tbody>
    </table>,
  );
  await expect(page.getByTestId(IDS.rowDuplicate)).toBeDisabled();
});

for (const { files, says } of [
  { files: 0, says: null },
  { files: 1, says: '1 file' },
  { files: 2, says: '2 files' },
]) {
  test(`a row of a page with ${files} files`, async ({ mount, page }) => {
    await mount(
      <table>
        <tbody>
          <PageRow
            row={{ ...row, files }}
            kind="yours"
            duplicating={false}
            onDuplicate={() => {}}
          />
        </tbody>
      </table>,
    );
    await expect(page.getByTestId(IDS.rowName)).toBeVisible();
    await expect(page.getByTestId(IDS.rowFiles)).toHaveText(says === null ? [] : [says]);
  });
}

test('keeps a line under a group’s last row, but not under the table’s', async ({
  mount,
  page,
}) => {
  await mount(
    <table className="border-collapse">
      <tbody>
        <PageRow row={row} kind="public" duplicating={false} onDuplicate={() => {}} />
      </tbody>
      <tbody>
        <PageRow row={row} kind="public" duplicating={false} onDuplicate={() => {}} />
      </tbody>
    </table>,
  );
  const rows = page.getByRole('row');
  await expect(rows.first()).toHaveCSS('border-bottom-width', '1px');
  await expect(rows.last()).toHaveCSS('border-bottom-width', '0px');
});
