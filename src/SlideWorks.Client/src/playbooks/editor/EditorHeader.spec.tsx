import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor, playbookVisibility } from '../../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import type { PlaybookEditorView } from '../types';
import { EditorHeaderHarness } from './testing/EditorHeaderHarness';

// The sample is someone else's, shared with the person; this is the same playbook as its owner sees it.
const own: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  owner: null,
  visibility: 'private',
  lastEdit: '2 min ago, Claude via MCP',
};
const PRIVATE_PAGES =
  "It uses 1 private page, Stakeholder voice. A public playbook can only use public pages, or people who run it would get text they can't see.";
const header = (view: PlaybookEditorView) => <EditorHeaderHarness view={view} />;

test.describe('EditorHeader', () => {
  test('shows the name, the last edit and the visibility switch for the owner', async ({
    mount,
    page,
  }) => {
    await stubPlaybooksApi(page);
    await mount(header(own));
    await expect(page.getByRole('heading', { name: own.name })).toBeVisible();
    await expect(page.getByText('Saved · edited 2 min ago, Claude via MCP')).toBeVisible();
    await expect(page.getByRole('link', { name: '← Playbooks' })).toHaveAttribute(
      'href',
      '/playbooks',
    );
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();
    await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(0);
  });

  test('owner switches a playbook to public', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      visibility: [
        { status: 200, json: playbookVisibility },
        { status: 200, json: { visibility: 'private', pagesMadePublic: [] } },
      ],
    });
    await mount(header(own));
    await page.getByRole('radio', { name: 'Public' }).click();
    await expect(page.getByRole('radio', { name: 'Public' })).toBeChecked();
    const sent = requests.filter((r) => r.call === 'visibility');
    expect(sent).toHaveLength(1);
    expect(sent[0].id).toBe(own.id);
    expect(sent[0].body).toEqual({ visibility: 'public', makePagesPublic: false });
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('radio', { name: 'Private' }).click();
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();
    expect(requests.filter((r) => r.call === 'visibility')[1].body).toEqual({
      visibility: 'private',
      makePagesPublic: false,
    });
  });

  test('public switch with private pages offers make both public', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      visibility: [
        { status: 400, json: { error: 'private_pages', message: PRIVATE_PAGES } },
        { status: 200, json: playbookVisibility },
      ],
    });
    await mount(header(own));
    await page.getByRole('radio', { name: 'Public' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Make "${own.name}" public?` })).toBeVisible();
    await expect(dialog).toContainText(PRIVATE_PAGES);
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();

    await dialog.getByRole('button', { name: 'Make both public' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Public' })).toBeChecked();
    expect(requests.filter((r) => r.call === 'visibility').map((r) => r.body)).toEqual([
      { visibility: 'public', makePagesPublic: false },
      { visibility: 'public', makePagesPublic: true },
    ]);
  });

  test('make both public refused too closes the dialog, stays private and says why', async ({
    mount,
    page,
  }) => {
    const requests = await stubPlaybooksApi(page, {
      visibility: [
        { status: 400, json: { error: 'private_pages', message: PRIVATE_PAGES } },
        { status: 403, json: { error: 'not_owner', message: 'Only its owner can do that.' } },
      ],
    });
    await mount(header(own));
    await page.getByRole('radio', { name: 'Public' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Make both public' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.visibilityError)).toHaveText(
      'Only its owner can do that.',
    );
    expect(requests.filter((r) => r.call === 'visibility').map((r) => r.body)).toEqual([
      { visibility: 'public', makePagesPublic: false },
      { visibility: 'public', makePagesPublic: true },
    ]);
  });

  test('cancelling make both public leaves the playbook private', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      visibility: { status: 400, json: { error: 'private_pages', message: PRIVATE_PAGES } },
    });
    await mount(header(own));
    await page.getByRole('radio', { name: 'Public' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();
    expect(requests.filter((r) => r.call === 'visibility')).toHaveLength(1);
  });

  test("switch refused shows the server's sentence and stays where it was", async ({
    mount,
    page,
  }) => {
    await stubPlaybooksApi(page, {
      visibility: {
        status: 403,
        json: { error: 'not_owner', message: 'Only its owner can do that.' },
      },
    });
    await mount(header(own));
    await page.getByRole('radio', { name: 'Public' }).click();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.visibilityError)).toHaveText(
      'Only its owner can do that.',
    );
    await expect(page.getByRole('radio', { name: 'Private' })).toBeChecked();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a switch to private refused stays public and says why', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      visibility: { status: 500, json: { error: 'boom', message: 'Could not change that.' } },
    });
    await mount(header({ ...own, visibility: 'public' }));
    await page.getByRole('radio', { name: 'Private' }).click();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.visibilityError)).toHaveText(
      'Could not change that.',
    );
    await expect(page.getByRole('radio', { name: 'Public' })).toBeChecked();
  });

  test('deletes after confirming and returns to the list', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: `Delete "${own.name}"?` })).toBeVisible();
    await expect(dialog).toContainText(
      "Agents can't find it after this. Decks made from it stay as they are.",
    );
    expect(requests.filter((request) => request.call === 'delete')).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks');
    const deletes = requests.filter((request) => request.call === 'delete');
    expect(deletes).toHaveLength(1);
    expect(deletes[0].id).toBe(own.id);
  });

  test('words the delete dialog', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(header(own));
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await expect(page.getByRole('dialog')).toContainText(
      "Agents can't find it after this. Decks made from it stay as they are.",
    );
  });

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

  test("someone else's playbook has no switch", async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(header(playbookEditor));
    await expect(page.getByRole('heading', { name: playbookEditor.name })).toBeVisible();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.visibilitySwitch)).toHaveCount(0);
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
  test('says whose it is and duplicates to my playbooks', async ({ mount, page }) => {
    const copy = { ...own, id: 'pbk_Copy00000002' };
    const requests = await stubPlaybooksApi(page, { duplicate: { status: 201, json: copy } });
    await mount(header(playbookEditor));
    const banner = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.readOnlyBanner);
    await expect(banner).toContainText(
      `${playbookEditor.owner} made this public. You can run it from your agent. To change it, make your own copy.`,
    );
    await banner.getByRole('button', { name: 'Duplicate to my playbooks' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${copy.id}`);
    expect(requests.filter((request) => request.call === 'duplicate')).toHaveLength(1);
  });
});

test('screenshot: make both public dialog', async ({ mount, page }) => {
  await stubPlaybooksApi(page, {
    visibility: { status: 400, json: { error: 'private_pages', message: PRIVATE_PAGES } },
  });
  await mount(header(own));
  await page.getByRole('radio', { name: 'Public' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveScreenshot('make-both-public-dialog.png');
});
