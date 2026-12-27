import { test, expect } from '@playwright/experimental-ct-react';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { stubPagesApi } from '../../../test-support/stubPagesApi';
import { PageEditorHarness } from './testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

const at = { hooksConfig: { route: `/playbooks/pages/${pageEditor.id}` } };
const openDelete = async (page: import('playwright/test').Page) => {
  await page.getByRole('button', { name: 'More' }).click();
  await page.getByTestId(PAGE_EDITOR_TEST_IDS.deleteItem).click();
};

test.describe('PageDeleteDialog', () => {
  test('delete says how many playbooks lose it', async ({ mount, page }) => {
    const requests = await stubPagesApi(page);
    await mount(<PageEditorHarness />, at);
    await openDelete(page);

    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: `Delete "${pageEditor.name}"?` }),
    ).toBeVisible();
    await expect(dialog).toContainText(
      "It's in 3 playbooks. The part shows as missing there, and their runs skip it.",
    );
    await expect(dialog.getByRole('button', { name: 'Delete page' })).toHaveClass(/\bbtn-danger\b/);
    await dialog.getByRole('button', { name: 'Delete page' }).click();

    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages');
    const deletes = requests.filter((request) => request.call === 'delete');
    expect(deletes).toHaveLength(1);
    expect(deletes[0].id).toBe(pageEditor.id);
  });

  test('one playbook reads "1 playbook"', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: { ...pageEditor, usedIn: { yours: [], others: 1 } } },
    });
    await mount(<PageEditorHarness />, at);
    await openDelete(page);
    await expect(page.getByRole('dialog')).toContainText(
      "It's in 1 playbook. The part shows as missing there, and their runs skip it.",
    );
  });

  test('delete counts from a re-read, not from when the editor opened', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: [
        { json: { ...pageEditor, usedIn: { yours: [], others: 0 } } },
        { json: { ...pageEditor, usedIn: { yours: [], others: 1 } } },
      ],
    });
    await mount(<PageEditorHarness />, at);
    await openDelete(page);
    await expect(page.getByRole('dialog')).toContainText(
      "It's in 1 playbook. The part shows as missing there, and their runs skip it.",
    );
  });

  test('a page in no playbook has no line about missing parts', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: { ...pageEditor, usedIn: { yours: [], others: 0 } } },
    });
    await mount(<PageEditorHarness />, at);
    await openDelete(page);
    await expect(page.getByRole('dialog')).not.toContainText('shows as missing');
  });

  test('a refused delete shows the sentence and stays on the page', async ({ mount, page }) => {
    const message = 'Only the owner can change this page. Duplicate it to make your own copy.';
    await stubPagesApi(page, { delete: { status: 400, json: { error: 'not_owner', message } } });
    await mount(<PageEditorHarness />, at);
    await openDelete(page);
    await page.getByRole('button', { name: 'Delete page' }).click();

    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.header).getByRole('alert')).toHaveText(
      message,
    );
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${pageEditor.id}`);
  });
});
