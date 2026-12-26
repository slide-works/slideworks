import { test, expect } from '@playwright/experimental-ct-react';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { stubPagesApi } from '../../../test-support/stubPagesApi';
import { PageEditorHarness } from './testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS as IDS } from './testIds';
import type { PageEditorView } from '../types';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const at = (view: PageEditorView) => ({ hooksConfig: { route: `/playbooks/pages/${view.id}` } });
const prefill = { name: 'Release notes', shortName: 'notes', purpose: 'What shipped', text: '' };
const BROUGHT = 'Brought over from the new playbook. Nothing is saved yet.';

test.describe('PageForm', () => {
  test('Save names each missing field and focuses the first', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    const purpose = page.getByLabel('What it is for');
    const text = page.getByLabel('Text', { exact: true });
    await purpose.fill(' ');
    await text.fill('');
    await expect(page.getByText('Fill this in to save.')).toHaveCount(0);

    await page.getByTestId(IDS.save).click();

    await expect(page.getByText('Fill this in to save.')).toHaveCount(2);
    await expect(purpose).toBeFocused();
    await expect(purpose).toHaveAttribute('aria-invalid', 'true');
    await expect(text).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByTestId(IDS.name)).not.toHaveAttribute('aria-invalid');
    expect(requests.filter((request) => request.call === 'save')).toHaveLength(0);

    await purpose.fill('Read the sprint');
    await expect(page.getByText('Fill this in to save.')).toHaveCount(1);
    await expect(purpose).not.toHaveAttribute('aria-invalid');
  });

  test('after a save the missing-field hint waits for Save again', async ({ mount, page }) => {
    const saved = { ...own, purpose: 'Read the sprint', revision: own.revision + 1 };
    await stubPagesApi(page, { get: { json: own }, save: { json: saved } });
    await mount(<PageEditorHarness />, at(own));
    const purpose = page.getByLabel('What it is for');
    const hint = page.getByText('Fill this in to save.');
    await purpose.fill('');
    await page.getByTestId(IDS.save).click();
    await expect(hint).toHaveCount(1);
    await purpose.fill(saved.purpose);
    await page.getByTestId(IDS.save).click();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);

    await purpose.fill('');
    await expect(page.getByText('Unsaved changes')).toBeVisible();
    await expect(hint).toHaveCount(0);
    await page.getByTestId(IDS.save).click();
    await expect(hint).toHaveCount(1);
  });

  test('Load their version clears the missing-field hint', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1 };
    await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: { status: 409, json: { error: 'revision_stale', message: 'Changed.' } },
    });
    await mount(<PageEditorHarness />, at(own));
    const purpose = page.getByLabel('What it is for');
    const hint = page.getByText('Fill this in to save.');
    await page.getByTestId(IDS.save).click();
    await purpose.fill('');
    await page.getByTestId(IDS.saveMine).click();
    await expect(hint).toHaveCount(1);

    await page.getByTestId(IDS.loadTheirs).click();
    await expect(purpose).toHaveValue(fresh.purpose);
    await purpose.fill('');
    await expect(hint).toHaveCount(0);
  });

  test('a saved page renamed from the menu keeps its short name', async ({ mount, page }) => {
    const renamed = { ...own, name: 'Release numbers, weekly', revision: own.revision + 1 };
    const requests = await stubPagesApi(page, { get: { json: own }, save: { json: renamed } });
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.more).click();
    await page.getByTestId(IDS.renameItem).click();
    const name = page.getByTestId(IDS.name);
    await expect(name).toBeFocused();
    // The whole name is selected, so typing replaces it.
    await page.keyboard.type(renamed.name);
    await expect(name).toHaveValue(renamed.name);
    await page.getByTestId(IDS.save).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(renamed.name);
    const save = requests.find((request) => request.call === 'save');
    expect(save?.body).toMatchObject({ name: renamed.name, shortName: own.shortName });
  });

  test('the new page form starts from the playbook form', async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PageEditorHarness state={{ prefill }} />, {
      hooksConfig: { route: '/arrive' },
    });
    await expect(page.getByTestId(IDS.name)).toHaveValue(prefill.name);
    await expect(page.getByTestId(IDS.shortName)).toHaveValue(prefill.shortName);
    await expect(page.getByTestId(IDS.purpose)).toHaveValue(prefill.purpose);
    await expect(page.getByTestId(IDS.text)).toHaveValue('');
    await expect(page.getByTestId(IDS.broughtOver)).toHaveText(BROUGHT);
    // A short name that was brought over stays when the name changes.
    await page.getByTestId(IDS.name).fill('Other');
    await expect(page.getByTestId(IDS.shortName)).toHaveValue(prefill.shortName);
  });

  test('a prefill of the wrong shape is ignored', async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PageEditorHarness state={{ prefill: { ...prefill, text: 4 } }} />, {
      hooksConfig: { route: '/arrive' },
    });
    await expect(page.getByTestId(IDS.name)).toHaveValue('');
    await expect(page.getByTestId(IDS.purpose)).toHaveValue('');
    await expect(page.getByTestId(IDS.broughtOver)).toHaveCount(0);
  });
});
