import { test, expect } from '@playwright/experimental-ct-react';
import { pageEditor } from '../../test-support/fixtures/pages';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { FILE_LIST_TEST_IDS } from './fileList/testIds';
import { PageViewPanel } from './PageViewPanel';
import { PICKER_TEST_IDS } from './picker/testIds';

test.describe('PageViewPanel', () => {
  test('view panel shows the page read only', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: { ...pageEditor, owner: 'Alex Chen', visibility: 'public' } },
    });
    let closed = 0;
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => closed++} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelName)).toHaveText(pageEditor.name);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelOwner)).toHaveText('By Alex Chen');
    await expect(page.getByTestId(PICKER_TEST_IDS.panelVisibility)).toHaveText('Public');
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveText(pageEditor.text);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(requests.map((r) => r.id)).toEqual([pageEditor.id]);
    await page.getByTestId(PICKER_TEST_IDS.panelClose).click();
    expect(closed).toBe(1);
  });

  test('view panel says when the page is gone', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { status: 404, json: { error: 'not_found', message: 'Not found.' } },
    });
    await mount(<PageViewPanel pageId="pg_gone" onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelGone)).toHaveText(
      "This page isn't there for you any more. Its owner may have made it private or deleted it.",
    );
  });

  test('view panel renders nothing while closed', async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PageViewPanel pageId={null} onClose={() => {}} />);
    await expect(page.getByTestId('page-view-panel')).toHaveCount(0);
  });

  test('view panel never shows an earlier answer while a reopened page loads', async ({
    mount,
    page,
  }) => {
    const gone = { status: 404, json: { error: 'not_found', message: 'Not found.' } };
    await stubPagesApi(page, { get: [{ json: pageEditor }, gone] });
    const component = await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveText(pageEditor.text);
    await component.update(<PageViewPanel pageId={null} onClose={() => {}} />);
    await component.update(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveCount(0);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelGone)).toBeVisible();
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveCount(0);
  });

  for (const count of [0, 1, 2]) {
    test(`view panel lists ${count} files`, async ({ mount, page }) => {
      const files = pageEditor.files.slice(0, count);
      await stubPagesApi(page, { get: { json: { ...pageEditor, files } } });
      await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
      await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toBeVisible();
      await expect(page.getByTestId(FILE_LIST_TEST_IDS.list)).toHaveCount(count === 0 ? 0 : 1);
      await expect(page.getByTestId(FILE_LIST_TEST_IDS.row)).toContainText(
        files.map((file) => file.name),
      );
      // The person's own page needs no warning about someone else's files.
      await expect(page.getByTestId(FILE_LIST_TEST_IDS.note)).toHaveCount(0);
    });
  }

  test("view panel opens a text file of someone else's page as plain text", async ({
    mount,
    page,
  }) => {
    const [script, sheet] = pageEditor.files;
    await stubPagesApi(page, { get: { json: { ...pageEditor, owner: 'Sam Rivera' } } });
    await page.route(`**/api/page-files/${script.id}/content`, (route) =>
      route.fulfill({ contentType: 'text/plain', body: 'print("<b>hi</b>")' }),
    );
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(FILE_LIST_TEST_IDS.note)).toHaveText(
      "These files are Sam Rivera's. An agent that runs a playbook with this page may run them on your laptop, so check them first.",
    );
    const rows = page.getByTestId(FILE_LIST_TEST_IDS.row);
    await expect(rows.nth(0)).toContainText(`1.4 KB · changed ${script.changed}`);
    await expect(rows.nth(1)).toContainText('not text, so it can’t be shown here');
    await expect(rows.nth(1).getByTestId(FILE_LIST_TEST_IDS.view)).toHaveCount(0);
    await expect(page.getByRole('link', { name: `Download ${sheet.name}` })).toHaveAttribute(
      'href',
      `/api/page-files/${sheet.id}/content`,
    );

    await page.getByRole('button', { name: `View ${script.name}` }).click();
    await expect(page.getByTestId(FILE_LIST_TEST_IDS.text)).toHaveText('print("<b>hi</b>")');
    await expect(page.getByTestId(FILE_LIST_TEST_IDS.dialog)).toContainText(
      `1.4 KB · from the page ${pageEditor.name} by Sam Rivera`,
    );
    await page.getByTestId(FILE_LIST_TEST_IDS.close).click();
    await expect(page.getByTestId(FILE_LIST_TEST_IDS.dialog)).toHaveCount(0);
  });

  test('view panel says when a file went away', async ({ mount, page }) => {
    const [script] = pageEditor.files;
    await stubPagesApi(page, { get: { json: { ...pageEditor, owner: 'Sam Rivera' } } });
    await page.route(`**/api/page-files/${script.id}/content`, (route) =>
      route.fulfill({ status: 404 }),
    );
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await page.getByRole('button', { name: `View ${script.name}` }).click();
    await expect(page.getByTestId(FILE_LIST_TEST_IDS.error)).toHaveText(
      `Couldn't open ${script.name}. Sam Rivera removed it or made the page private.`,
    );
  });
});
