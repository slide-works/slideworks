import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import type { PlaybookEditorView } from '../types';
import { PlaybookFormHarness } from './testing/PlaybookFormHarness';

const empty: PlaybookEditorView = {
  ...playbookEditor,
  id: '',
  name: '',
  shortName: '',
  purpose: '',
  template: null,
  prompt: '',
  inputs: [],
  revision: 0,
  canEdit: true,
};

// The sample is someone else's, shared with the person; this is the same playbook as its owner sees it.
const own: PlaybookEditorView = { ...playbookEditor, canEdit: true, owner: null, template: null };

const form = (view: PlaybookEditorView, isNew: boolean) => (
  <PlaybookFormHarness view={view} isNew={isNew} />
);

test.describe('PlaybookForm', () => {
  test('saves a new playbook and opens it', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(form(empty, true));
    const save = page.getByRole('button', { name: 'Save' });
    await expect(save).toBeDisabled();

    await page.getByLabel('Name', { exact: true }).fill('Sprint review');
    // The short name follows the name until it is edited.
    await expect(page.getByLabel('Short name')).toHaveValue('sprint-review');
    await page.getByLabel('What it is for').fill('The end-of-sprint deck');
    await expect(page.getByLabel('Prompt', { exact: true })).toHaveValue(/## Who it's for/);
    await expect(save).toBeEnabled();
    await save.click();

    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${playbookEditor.id}`);
    const create = requests.filter((request) => request.call === 'create');
    expect(create).toHaveLength(1);
    expect(create[0].body).toMatchObject({
      name: 'Sprint review',
      shortName: 'sprint-review',
      purpose: 'The end-of-sprint deck',
      template: null,
      inputs: [],
    });
  });

  test("shows the server's message under short name on short_name_taken", async ({
    mount,
    page,
  }) => {
    const message = 'You already have a playbook called sprint-review.';
    await stubPlaybooksApi(page, {
      save: { status: 400, json: { error: 'short_name_taken', field: 'shortName', message } },
    });
    await mount(form(own, false));
    await page.getByRole('button', { name: 'Save' }).click();

    const field = page.locator('label', { hasText: 'Short name' });
    await expect(field.getByRole('alert')).toHaveText(message);
  });

  test('shows the conflict card on 409 and saves over it', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, lastEdit: '1 min ago, Claude via MCP' };
    const requests = await stubPlaybooksApi(page, {
      save: [
        {
          status: 409,
          json: { error: 'revision_stale', message: 'This playbook changed after you opened it.' },
        },
        { status: 200, json: fresh },
      ],
      get: { status: 200, json: fresh },
    });
    await mount(form(own, false));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const card = page.getByRole('alert', { name: 'Changed while you were editing' });
    await expect(card).toContainText('Saved 1 min ago, Claude via MCP, after you opened it.');
    // The form keeps what the person typed.
    await expect(page.getByLabel('What it is for')).toHaveValue('Mine');

    await card.getByRole('button', { name: 'Save mine over it' }).click();
    await expect(card).toHaveCount(0);
    const saves = requests.filter((request) => request.call === 'save');
    expect(saves.map((request) => (request.body as { revision: number }).revision)).toEqual([
      own.revision,
      fresh.revision,
    ]);
    expect(saves[1].body).toMatchObject({ purpose: 'Mine' });
  });

  test('reloads theirs from the conflict card', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, purpose: 'Theirs' };
    await stubPlaybooksApi(page, {
      save: { status: 409, json: { error: 'revision_stale', message: 'stale' } },
      get: { status: 200, json: fresh },
    });
    await mount(form(own, false));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Reload theirs' }).click();
    await expect(page.getByRole('alert', { name: 'Changed while you were editing' })).toHaveCount(
      0,
    );
    await expect(page.getByLabel('What it is for')).toHaveValue('Theirs');
    await expect(page.getByTestId('harness-revision')).toHaveText(String(fresh.revision));
  });

  test('blocks save over 50,000 characters with the cut text', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    await page.getByLabel('Prompt', { exact: true }).fill('x'.repeat(50_012));
    await expect(page.getByText('50,012 / 50,000. Cut 12 characters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  test('holds Save mine over it back over 50,000 characters', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      save: { status: 409, json: { error: 'revision_stale', message: 'stale' } },
      get: { status: 200, json: { ...own, revision: own.revision + 1 } },
    });
    await mount(form(own, false));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const over = page.getByRole('button', { name: 'Save mine over it' });
    await expect(over).toBeEnabled();
    await page.getByLabel('Prompt', { exact: true }).fill('x'.repeat(50_001));
    await expect(over).toBeDisabled();
  });

  test('holds Save back for an input without a description', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    await page.getByLabel('Input 1 description').fill('');
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await expect(page.getByRole('alert')).toContainText('Input sprint: descriptions are up to 200');
  });

  test('is read only when canEdit is false', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(playbookEditor, false));
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByLabel('Name', { exact: true })).toHaveJSProperty('readOnly', true);
    await expect(page.getByLabel('Prompt', { exact: true })).toHaveJSProperty('readOnly', true);
    await expect(page.getByLabel('Template')).toBeDisabled();
    await expect(page.getByRole('button', { name: '+ Add input' })).toHaveCount(0);
  });

  test('marks a template the person cannot use', async ({ mount, page }) => {
    const template = {
      ref: 'tpl_gone',
      name: 'Old look',
      usable: false,
      reason: 'archived' as const,
    };
    await stubPlaybooksApi(page);
    await mount(form({ ...own, template }, false));
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.templateWarning)).toHaveText('Archived');
    await page.getByLabel('Template').selectOption('');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.templateWarning)).toHaveCount(0);
  });

  test('screenshot: playbook editor', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    await expect(page.getByLabel('Template')).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toHaveScreenshot('playbook-editor.png');
  });
});
