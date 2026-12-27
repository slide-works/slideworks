import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import { PARTS_TEST_IDS } from './parts/testIds';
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
  parts: [],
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
    await save.click();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toBeVisible();
    expect(requests.filter((request) => request.call === 'create')).toHaveLength(0);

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

  // Changed for SW-1430 (D11): the prompt is no longer capped at 50,000; the joined meter turns amber and Save stays on.
  test('meter turns amber over 50,000 and Save stays on', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    await page.getByLabel('Prompt', { exact: true }).fill('x'.repeat(50_012));
    await expect(page.getByTestId(PARTS_TEST_IDS.meter)).toHaveAttribute('data-over', 'true');
    await expect(page.getByTestId(PARTS_TEST_IDS.meterNote)).toHaveText(
      'Longer than one prompt usually is. It still saves.',
    );
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
  });

  // Changed for SW-1430 (D11): over 50,000 no longer holds the button back.
  test('keeps Save mine over it on over 50,000 characters', async ({ mount, page }) => {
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
    await expect(over).toBeEnabled();
  });

  test('save sends parts in order', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(form(own, false));
    await page.getByRole('button', { name: 'Move own text up' }).click();
    await page.getByRole('button', { name: 'Remove Stakeholder voice' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => requests.filter((r) => r.call === 'save')).toHaveLength(1);
    const body = requests.find((r) => r.call === 'save')?.body as {
      parts: unknown;
      prompt: string;
    };
    expect(body.parts).toEqual([
      { kind: 'page', pageId: 'pg_K3m9QaV2xR8t' },
      { kind: 'prompt' },
      { kind: 'page', pageId: 'pg_Rb8vJm4Xt6Ne' },
    ]);
    expect(body.prompt).toBe(own.prompt);
  });

  test('private pages refusal offers make both public and resaves', async ({ mount, page }) => {
    const message =
      'It uses 1 private page, Stakeholder voice. A public playbook can only use public pages, or people who run it would get text they can’t see.';
    const requests = await stubPlaybooksApi(page, {
      save: [
        { status: 400, json: { error: 'private_pages', field: null, message } },
        { status: 200, json: own },
      ],
    });
    await mount(form(own, false));
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const dialog = page.getByTestId('page-visibility-dialog');
    await expect(dialog).toContainText(message);
    await expect(dialog).toContainText('Make "Sprint review" public?');
    await dialog.getByRole('button', { name: 'Make both public' }).click();
    await expect(dialog).toHaveCount(0);
    const saves = requests.filter((r) => r.call === 'save').map((r) => r.body as object);
    expect(saves).toHaveLength(2);
    expect(saves[0]).not.toHaveProperty('makePagesPublic');
    expect(saves[1]).toMatchObject({ makePagesPublic: true, revision: own.revision });
  });

  test('joined panel shows the saved text and says save to see changes', async ({
    mount,
    page,
  }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    const panel = page.getByTestId(PARTS_TEST_IDS.joined);
    // Folded until asked for.
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedText)).toBeHidden();
    await panel.getByText('What the agent reads').click();
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedText)).toContainText(
      'This prompt is joined from 4 parts.',
    );
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedStale)).toHaveCount(0);
    await page.getByRole('button', { name: 'Move own text up' }).click();
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedStale)).toHaveText(
      'Save to see your changes here.',
    );
    // The panel still shows the saved text.
    await expect(page.getByTestId(PARTS_TEST_IDS.joinedText)).toContainText(
      'This prompt is joined from 4 parts.',
    );
  });

  test('hides the joined panel for a new playbook', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(empty, true));
    await expect(page.getByTestId(PARTS_TEST_IDS.joined)).toHaveCount(0);
  });

  test('holds Save back for an input without a description', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(form(own, false));
    await page.getByLabel('Input 1 description').fill('');
    await expect(page.getByRole('alert')).toContainText('Input sprint: descriptions are up to 200');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveText(
      'Not saved yet. Fill in: Input 1 description.',
    );
    expect(requests.filter((request) => request.call === 'save')).toHaveLength(0);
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

  test('screenshot: playbook editor with parts', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(form(own, false));
    await expect(page.getByLabel('Template')).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toHaveScreenshot(
      'playbook-editor-with-parts.png',
    );
  });
});
