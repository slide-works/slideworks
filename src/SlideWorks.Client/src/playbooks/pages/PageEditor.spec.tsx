import { test, expect } from '@playwright/experimental-ct-react';
import { pageEditor } from '../../test-support/fixtures/pages';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PageEditorHarness } from './editor/testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS } from './editor/testIds';
import type { PageEditorView } from './types';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const theirs: PageEditorView = { ...pageEditor, canEdit: false, owner: 'Mira Okafor' };
const at = (view: PageEditorView) => ({ hooksConfig: { route: `/playbooks/pages/${view.id}` } });

test.describe('PageEditor', () => {
  test('new page saves and opens its editor', async ({ mount, page }) => {
    const requests = await stubPagesApi(page);
    await mount(<PageEditorHarness />, { hooksConfig: { route: '/playbooks/pages/new' } });
    const save = page.getByRole('button', { name: 'Save' });
    await expect(save).toBeDisabled();
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.visibilityPrivate)).toBeChecked();

    await page.getByLabel('Name', { exact: true }).fill('Sprint data');
    // The short name follows the name until it is edited.
    await expect(page.getByLabel('Short name')).toHaveValue('sprint-data');
    await page.getByLabel('What it is for').fill('Read the sprint');
    await page.getByLabel('Text', { exact: true }).fill('## Sprint\n- Use **sprint**.');
    await expect(save).toBeEnabled();
    await save.click();

    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${pageEditor.id}`);
    const create = requests.filter((request) => request.call === 'create');
    expect(create).toHaveLength(1);
    expect(create[0].body).toEqual({
      name: 'Sprint data',
      shortName: 'sprint-data',
      purpose: 'Read the sprint',
      text: '## Sprint\n- Use **sprint**.',
      visibility: 'private',
    });
  });

  test('a new page can be saved public', async ({ mount, page }) => {
    const requests = await stubPagesApi(page);
    await mount(<PageEditorHarness />, { hooksConfig: { route: '/playbooks/pages/new' } });
    await page.getByLabel('Name', { exact: true }).fill('Sprint data');
    await page.getByLabel('What it is for').fill('Read the sprint');
    await page.getByLabel('Text', { exact: true }).fill('Use it.');
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.visibilityPublic).check();
    await page.getByRole('button', { name: 'Save' }).click();

    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${pageEditor.id}`);
    const create = requests.filter((request) => request.call === 'create');
    expect(create).toHaveLength(1);
    expect(create[0].body).toMatchObject({ visibility: 'public', name: 'Sprint data' });
    expect(requests.filter((request) => request.call === 'visibility')).toHaveLength(0);
  });

  test('stale save shows the conflict card', async ({ mount, page }) => {
    const message = 'This page changed after you opened it.';
    const fresh = { ...own, revision: own.revision + 1, lastEdit: '1 min ago, Claude via MCP' };
    const requests = await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: [
        { status: 409, json: { error: 'revision_stale', message } },
        { status: 200, json: fresh },
      ],
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const card = page.getByRole('alert', { name: 'Changed while you were editing' });
    await expect(card).toContainText(message);
    // The form keeps what the person typed.
    await expect(page.getByLabel('What it is for')).toHaveValue('Mine');

    await card.getByRole('button', { name: 'Save mine over it' }).click();
    await expect(card).toHaveCount(0);
    const saves = requests.filter((request) => request.call === 'save');
    expect(saves.map((request) => (request.body as { revision: number }).revision)).toEqual([
      own.revision,
      fresh.revision,
    ]);
  });

  test('stale save can load their version', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, purpose: 'Theirs' };
    await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: { status: 409, json: { error: 'revision_stale', message: 'Changed.' } },
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Load their version' }).click();
    await expect(page.getByLabel('What it is for')).toHaveValue('Theirs');
  });

  test("someone else's public page is read only with Duplicate", async ({ mount, page }) => {
    const copy = { ...own, id: 'pg_Copy00000002' };
    const requests = await stubPagesApi(page, {
      get: { json: theirs },
      duplicate: { status: 201, json: copy },
    });
    await mount(<PageEditorHarness />, at(theirs));
    await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute('readonly', '');
    await expect(page.getByLabel('Text', { exact: true })).toHaveAttribute('readonly', '');
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.visibilitySwitch)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
    const banner = page.getByTestId(PAGE_EDITOR_TEST_IDS.readOnlyBanner);
    await expect(banner).toContainText('Mira Okafor made this page public.');

    await banner.getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${copy.id}`);
    expect(requests.filter((request) => request.call === 'duplicate')).toHaveLength(1);
  });

  test("text over 50,000 shows the server's sentence under the counter", async ({
    mount,
    page,
  }) => {
    const message = 'The text is 50,001 characters. The limit is 50,000.';
    const requests = await stubPagesApi(page, {
      get: { json: own },
      save: { status: 400, json: { error: 'text_invalid', field: 'text', message } },
    });
    await mount(<PageEditorHarness />, at(own));
    const save = page.getByRole('button', { name: 'Save', exact: true });
    const text = page.getByLabel('Text', { exact: true });
    await text.fill('a'.repeat(50_000));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveText('50,000 / 50,000');
    await text.fill('a'.repeat(50_001));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveText('50,001 / 50,000');
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveClass(/text-bad/);
    await expect(save).toBeEnabled();
    await save.click();

    const under = page
      .getByTestId(PAGE_EDITOR_TEST_IDS.counter)
      .locator('xpath=following-sibling::*[1]');
    await expect(under).toHaveText(message);
    expect(requests.filter((request) => request.call === 'save')).toHaveLength(1);
  });

  test('screenshot: page editor', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.aboutCard)).toBeVisible();
    await expect(page).toHaveScreenshot('page-editor.png');
  });
});
