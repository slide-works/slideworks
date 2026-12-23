import { test, expect } from '@playwright/experimental-ct-react';
import type { LooksView } from '../../api/types';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';
import { PARTS_TEST_IDS } from './parts/testIds';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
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
  owner: null,
};

const builtIns = TEMPLATES.map(looksTemplateOf);
const fallback = builtIns.find((entry) => entry.isDefault)!;
const other = builtIns.find((entry) => !entry.isDefault)!;
const looks: LooksView = { templates: builtIns, palettes: PALETTES.map(looksPaletteOf) };
const catalogue = { looks: { json: looks } };

test.describe('PlaybookForm page offer', () => {
  test('carries what was typed to a new page, leaving the outline behind', async ({
    mount,
    page,
  }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.name).fill('Sprint data');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.purpose).fill('How to read a sprint');
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.makePage).click();

    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages/new');
    await expect(page.getByTestId('harness-state')).toHaveText(
      JSON.stringify({
        prefill: {
          name: 'Sprint data',
          shortName: 'sprint-data',
          purpose: 'How to read a sprint',
          text: '',
        },
      }),
    );
  });

  test('carries prompt text the person wrote', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.prompt).fill('Read the sprint.');
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.makePage).click();
    await expect(page.getByTestId('harness-state')).toContainText('"text":"Read the sprint."');
  });

  test('goes once there is a template', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    const offer = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.pageOffer);
    await expect(offer).toBeVisible();
    await page.getByTestId(PLAYBOOKS_TEST_IDS.template).selectOption(other.ref);
    await expect(offer).toHaveCount(0);
  });

  test('goes once there is an input', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.addInput).click();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.pageOffer)).toHaveCount(0);
  });

  test('is not there once the playbook has a page', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    const withPage = { ...empty, parts: playbookEditor.parts.slice(0, 1) };
    await mount(<PlaybookFormHarness view={withPage} isNew />);
    await expect(page.getByTestId(PARTS_TEST_IDS.editor)).toBeVisible();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.pageOffer)).toHaveCount(0);
  });

  test('is never on a saved playbook', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={{ ...empty, id: 'pbk_1' }} isNew={false} />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toBeVisible();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.pageOffer)).toHaveCount(0);
  });

  test('is not offered, nor is Browse, to someone who can only read', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={{ ...empty, canEdit: false }} isNew />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.template)).toBeDisabled();
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.pageOffer)).toHaveCount(0);
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates)).toHaveCount(0);
  });
});

test.describe('PlaybookForm templates', () => {
  test('names the default template from the looks', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.template).locator('option:checked'),
    ).toHaveText(`Default template (${fallback.label})`);
  });

  test('browses, previews and chooses a template', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates).click();

    const dialog = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateDialog);
    const note = dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateNote);
    await expect(note).toHaveText(`${fallback.label}: two sample slides`);
    await expect(dialog).toContainText(
      `${fallback.label}. Decks follow it if the default changes.`,
    );
    await expect(dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.openTemplates)).toHaveAttribute(
      'target',
      '_blank',
    );
    await dialog.getByRole('radio', { name: other.label }).check();
    await expect(note).toHaveText(`${other.label}: two sample slides`);
    await expect(dialog.getByTestId('look-preview-slide')).toHaveCount(2);
    await dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.chooseTemplate).click();

    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.template)).toHaveValue(other.ref);
  });

  test('keeps the choice on Cancel', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates).click();
    const dialog = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateDialog);
    await dialog.getByRole('radio', { name: other.label }).check();
    await dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.cancelTemplate).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.template)).toHaveValue('');
  });

  test('reloads on window focus and keeps the choice', async ({ mount, page }) => {
    const published = { ...other, ref: 'tpl_new', label: 'Just published', builtIn: false };
    await stubPlaybooksApi(page, {
      looks: [
        { json: looks },
        { json: { ...looks, templates: [published, ...builtIns] } },
        'network-down',
      ],
    });
    await mount(<PlaybookFormHarness view={empty} isNew />);
    const select = page.getByTestId(PLAYBOOKS_TEST_IDS.template);
    await select.selectOption(other.ref);

    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(select.locator('option', { hasText: 'Just published' })).toHaveCount(1);
    await expect(select).toHaveValue(other.ref);

    // A reload that fails leaves the list that was there.
    const failed = page.waitForEvent('requestfailed');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await failed;
    await expect(select.locator('option', { hasText: 'Just published' })).toHaveCount(1);
  });

  test('keeps the saved choice when templates fail to load', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, { looks: 'network-down' });
    const template = { ref: 'tpl_team', name: 'Team updates', usable: true, reason: null };
    const view = { ...playbookEditor, canEdit: true, owner: null, template };
    await mount(<PlaybookFormHarness view={view} isNew={false} />);

    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toContainText(
      "Can't reach SlideWorks.",
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.template)).toHaveValue('tpl_team');
    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates)).toBeDisabled();
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect.poll(() => requests.filter((r) => r.call === 'save')).toHaveLength(1);
    expect(requests.find((r) => r.call === 'save')?.body).toMatchObject({ template: 'tpl_team' });
  });

  test("checks no row for a template the person can't use", async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    const view = { ...playbookEditor, canEdit: true };
    await mount(<PlaybookFormHarness view={view} isNew={false} />);
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates).click();

    const dialog = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateDialog);
    await expect(dialog.getByRole('radio', { checked: true })).toHaveCount(0);
    await expect(dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.chooseTemplate)).toBeDisabled();
    await dialog.getByRole('radio', { name: 'Default template' }).check();
    await dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.chooseTemplate).click();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.template)).toHaveValue('');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.templateWarning)).toHaveCount(0);
  });

  test('screenshot: playbook template dialog', async ({ mount, page }) => {
    await stubPlaybooksApi(page, catalogue);
    await mount(<PlaybookFormHarness view={empty} isNew />);
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.browseTemplates).click();
    const dialog = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateDialog);
    await expect(dialog.getByTestId('look-preview-slide')).toHaveCount(2);
    await expect(dialog).toHaveScreenshot('playbook-template-dialog.png');
  });
});
