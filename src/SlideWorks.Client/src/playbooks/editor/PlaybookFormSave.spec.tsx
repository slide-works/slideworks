import { test, expect } from '@playwright/experimental-ct-react';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { stubPlaybooksApi, type PlaybookRequest } from '../../test-support/stubPlaybooksApi';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';
import { PARTS_TEST_IDS } from './parts/testIds';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import { PlaybookFormHarness } from './testing/PlaybookFormHarness';

// Someone's own playbook with every field filled.
const full: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  owner: null,
  template: null,
  parts: [],
  inputs: [
    { name: 'sprint', description: 'The sprint', required: true, example: '' },
    { name: 'team', description: 'The team', required: false, example: '' },
  ],
};

const MISSING = 'Fill this in to save.';

const sent = (requests: PlaybookRequest[]) => requests.filter((r) => r.call === 'save');

const FIELDS = [
  { label: 'Name', testId: PLAYBOOKS_TEST_IDS.name },
  { label: 'Short name', testId: PLAYBOOKS_TEST_IDS.shortName },
  { label: 'What it is for', testId: PLAYBOOKS_TEST_IDS.purpose },
  { label: 'Prompt', testId: PLAYBOOKS_TEST_IDS.prompt },
  { label: 'Input 1 name', testId: PLAYBOOKS_TEST_IDS.inputName(1) },
  { label: 'Input 2 description', testId: PLAYBOOKS_TEST_IDS.inputDescription(2) },
];

test.describe('PlaybookForm save', () => {
  for (const field of FIELDS) {
    test(`says ${field.label} is missing, sends nothing and focuses it`, async ({
      mount,
      page,
    }) => {
      const requests = await stubPlaybooksApi(page);
      await mount(<PlaybookFormHarness view={full} isNew={false} />);
      const control = page.getByTestId(field.testId);
      await control.fill('');
      await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

      await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveText(
        `Not saved yet. Fill in: ${field.label}.`,
      );
      await expect(page.getByText(MISSING)).toHaveCount(1);
      await expect(control).toHaveAttribute('aria-invalid', 'true');
      await expect(control).toBeFocused();
      await expect(control).toBeInViewport();
      expect(sent(requests)).toHaveLength(0);

      await control.fill('filled');
      await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveCount(0);
      await expect(page.getByText(MISSING)).toHaveCount(0);
      await expect(control).not.toHaveAttribute('aria-invalid', 'true');
    });
  }

  test('names every missing field in form order and focuses the first', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.inputDescription(2)).fill('  ');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.purpose).fill('');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

    const line = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems);
    await expect(line).toHaveText('Not saved yet. Fill in: What it is for, Input 2 description.');
    await expect(page.getByText(MISSING)).toHaveCount(2);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.purpose)).toBeFocused();
    expect(sent(requests)).toHaveLength(0);

    await page.getByTestId(PLAYBOOKS_TEST_IDS.purpose).fill('Back');
    await expect(line).toHaveText('Not saved yet. Fill in: Input 2 description.');
    await expect(page.getByText(MISSING)).toHaveCount(1);
  });

  test('does the same on Enter in a field as on Save', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.name).fill('');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.purpose).press('Enter');

    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveText(
      'Not saved yet. Fill in: Name.',
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.name)).toBeFocused();
    expect(sent(requests)).toHaveLength(0);

    await page.getByTestId(PLAYBOOKS_TEST_IDS.name).fill('Again');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.name).press('Enter');
    await expect.poll(() => sent(requests)).toHaveLength(1);
  });

  test('an empty own text part is marked invalid and linked to why', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    const box = page.getByTestId(PLAYBOOKS_TEST_IDS.prompt);
    await box.fill('');
    await expect(box).not.toHaveAttribute('aria-describedby');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

    await expect(box).toHaveAttribute('aria-invalid', 'true');
    await expect(box).toHaveAttribute('aria-describedby', 'playbook-prompt-missing');
    await expect(page.locator('#playbook-prompt-missing')).toHaveText(MISSING);
  });

  test('allows empty own text beside a page', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={{ ...playbookEditor, canEdit: true }} isNew={false} />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.prompt).fill('');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect.poll(() => sent(requests)).toHaveLength(1);
  });

  test('marks the prompt when there is neither own text nor a page', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    await page.getByRole('button', { name: 'Remove own text' }).click();
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveText(
      'Not saved yet. Fill in: Prompt.',
    );
    await expect(page.getByText(MISSING)).toHaveCount(1);
    await expect(page.getByTestId(PARTS_TEST_IDS.add)).toBeFocused();
    expect(sent(requests)).toHaveLength(0);
  });

  test('focuses a bad input name, which its row explains', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    const name = page.getByTestId(PLAYBOOKS_TEST_IDS.inputName(2));
    await name.fill('sprint');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.saveProblems)).toHaveText(
      'Not saved yet. Fix: Input 2 name.',
    );
    await expect(page.getByRole('listitem').filter({ has: name })).toContainText(
      'each name is used once',
    );
    await expect(name).toBeFocused();
    expect(sent(requests)).toHaveLength(0);
  });

  const REFUSALS = [
    { field: 'name', testId: PLAYBOOKS_TEST_IDS.name },
    { field: 'shortName', testId: PLAYBOOKS_TEST_IDS.shortName },
    { field: 'purpose', testId: PLAYBOOKS_TEST_IDS.purpose },
    { field: 'prompt', testId: PLAYBOOKS_TEST_IDS.prompt },
  ];
  for (const { field, testId } of REFUSALS) {
    test(`shows and focuses a refusal of ${field} until it is edited`, async ({ mount, page }) => {
      const message = `The server refuses ${field}.`;
      await stubPlaybooksApi(page, {
        save: { status: 400, json: { error: 'refused', field, message } },
      });
      await mount(<PlaybookFormHarness view={full} isNew={false} />);
      await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

      const control = page.getByTestId(testId);
      await expect(page.getByRole('alert')).toHaveText(message);
      await expect(control).toHaveAttribute('aria-invalid', 'true');
      await expect(control).toBeFocused();

      await control.fill('changed');
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(control).not.toHaveAttribute('aria-invalid', 'true');
    });
  }

  test('focuses a refusal that names no field', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      save: { status: 400, json: { error: 'refused', field: null, message: 'No.' } },
    });
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect(page.getByRole('alert')).toHaveText('No.');
    await expect(page.getByRole('alert')).toBeFocused();
  });

  test('screenshot: playbook form save errors', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybookFormHarness view={full} isNew={false} />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.purpose).fill('');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.inputDescription(2)).fill('');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toHaveScreenshot(
      'playbook-form-save-errors.png',
    );
  });
});
