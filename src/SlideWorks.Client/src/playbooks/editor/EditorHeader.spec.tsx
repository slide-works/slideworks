import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import type { PlaybookEditorView } from '../types';
import { EditorHeaderHarness } from './testing/EditorHeaderHarness';

// The sample is someone else's, shared with the person; this is the same playbook as its owner sees it.
const own: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  owner: null,
  sharedWith: 3,
  lastEdit: '2 min ago, Claude via MCP',
};
const header = (view: PlaybookEditorView) => <EditorHeaderHarness view={view} />;

test.describe('EditorHeader', () => {
  test('shows the name, the last edit and Share for the owner', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(header(own));
    await expect(page.getByRole('heading', { name: own.name })).toBeVisible();
    await expect(page.getByText('Saved · edited 2 min ago, Claude via MCP')).toBeVisible();
    await expect(page.getByRole('link', { name: '← Playbooks' })).toHaveAttribute(
      'href',
      '/playbooks',
    );
    await page.getByRole('button', { name: 'Share' }).click();
    await expect(page.getByTestId('harness-shares')).toHaveText('1');
  });

  test('deletes after confirming and returns to the list', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Delete "${own.name}"?` })).toBeVisible();
    await expect(dialog).toContainText(
      "Agents can't find it after this, and the 3 people it's shared with lose it. Decks made from it stay as they are.",
    );
    expect(requests.filter((request) => request.call === 'delete')).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks');
    const deletes = requests.filter((request) => request.call === 'delete');
    expect(deletes).toHaveLength(1);
    expect(deletes[0].id).toBe(own.id);
  });

  for (const [k, text] of [
    [
      1,
      "Agents can't find it after this, and the 1 person it's shared with loses it. Decks made from it stay as they are.",
    ],
    [0, "Agents can't find it after this. Decks made from it stay as they are."],
  ] as const) {
    test(`words the delete dialog for ${k} shared`, async ({ mount, page }) => {
      await stubPlaybooksApi(page);
      await mount(header({ ...own, sharedWith: k }));
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'Delete…' }).click();
      await expect(page.getByRole('dialog')).toContainText(text);
    });
  }

  test('clears a delete error when the dialog is reopened', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      delete: { status: 404, json: { error: 'not_found', message: 'That playbook is gone.' } },
    });
    await mount(header(own));
    const open = async () => {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'Delete…' }).click();
    };
    await open();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await open();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('keeps the playbook when the delete is cancelled', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(requests.filter((request) => request.call === 'delete')).toHaveLength(0);
  });

  test('says why when the delete fails and stays open', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      delete: { status: 404, json: { error: 'not_found', message: 'That playbook is gone.' } },
    });
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('alert')).toHaveText('That playbook is gone.');
    await expect(page.getByTestId('location')).toHaveText('/');
  });

  test('hides delete and share on a shared playbook', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(header(playbookEditor));
    await expect(page.getByRole('heading', { name: playbookEditor.name })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
  });

  test('duplicates and opens the copy', async ({ mount, page }) => {
    const copy = { ...own, id: 'pbk_Copy00000001', name: `${own.name} (copy)` };
    const requests = await stubPlaybooksApi(page, { duplicate: { status: 201, json: copy } });
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${copy.id}`);
    const duplicates = requests.filter((request) => request.call === 'duplicate');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0].id).toBe(own.id);
  });

  test('screenshot: playbook delete dialog', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page).toHaveScreenshot('playbook-delete-dialog.png');
  });
});

test.describe('ReadOnlyBanner', () => {
  test('says who shared it and duplicates to my playbooks', async ({ mount, page }) => {
    const copy = { ...own, id: 'pbk_Copy00000002' };
    const requests = await stubPlaybooksApi(page, { duplicate: { status: 201, json: copy } });
    await mount(header(playbookEditor));
    const banner = page.getByTestId(PLAYBOOKS_TEST_IDS.readOnlyBanner);
    await expect(banner).toContainText(
      `${playbookEditor.owner} shared this with you. You can run it from your agent. To change it, make your own copy.`,
    );
    await banner.getByRole('button', { name: 'Duplicate to my playbooks' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${copy.id}`);
    expect(requests.filter((request) => request.call === 'duplicate')).toHaveLength(1);
  });
});
