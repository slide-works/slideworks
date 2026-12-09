import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { playbookSharing } from '../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { stubTemplatesApi } from '../test-support/stubTemplatesApi';
import { PlaybookShareDialogHarness } from './testing/PlaybookShareDialogHarness';
import { PLAYBOOKS_TEST_IDS } from './testIds';

const id = 'pbk_7Hq2xVm4Tn8K';
const templateId = playbookSharing.templateWarning?.templateId ?? '';
const clean = { ...playbookSharing, templateWarning: null };
const priv = { level: 'private', viewers: [], link: playbookSharing.link, templateWarning: null };

const open = async (page: Page) => {
  await page.getByTestId('open-playbook-share').click();
  return page.getByTestId(PLAYBOOKS_TEST_IDS.shareDialog);
};

test.describe('PlaybookShareDialog', () => {
  test('switches to named people and saves at once', async ({ mount, page }) => {
    const saved = { ...clean, viewers: ['sam@team.example'] };
    const requests = await stubPlaybooksApi(page, {
      sharing: { json: priv },
      setSharing: [{ json: { ...clean, viewers: [] } }, { json: saved }],
    });
    await mount(<PlaybookShareDialogHarness playbookId={id} />);
    const dialog = await open(page);

    await expect(dialog.getByRole('radio', { name: 'Private' })).toBeChecked();
    await expect(dialog).toContainText(
      'People you share with can run it and copy it, not edit it. There are no versions: what you save is what their next run uses.',
    );
    await dialog.getByRole('radio', { name: 'Named people' }).click();
    const input = dialog.getByTestId('sharing-email-input');
    await input.fill('sam@team.example');
    await input.press('Enter');
    await expect(dialog.getByTestId('sharing-chip-email')).toHaveText(['sam@team.example']);
    expect(requests.filter((request) => request.call === 'setSharing')).toEqual([
      { call: 'setSharing', id, body: { level: 'named' } },
      { call: 'setSharing', id, body: { level: 'named', viewers: ['sam@team.example'] } },
    ]);

    await dialog.getByTestId('playbook-share-done').click();
    await expect(page.getByTestId('harness-closed')).toContainText('sam@team.example');
  });

  test('warns about the template and shares it too', async ({ mount, page }) => {
    const templates = await stubTemplatesApi(page, {
      sharing: { json: { level: 'private', viewers: [], link: 'x' } },
    });
    const requests = await stubPlaybooksApi(page, {
      sharing: [{ json: playbookSharing }, { json: clean }],
    });
    await mount(<PlaybookShareDialogHarness playbookId={id} />);
    const dialog = await open(page);

    await expect(dialog).toContainText("mira@team.example can't use the template Team updates.");
    await dialog.getByRole('button', { name: 'Share Team updates with them too' }).click();
    await expect(page.getByTestId('playbook-template-warning')).toHaveCount(0);

    expect(templates.map((request) => request.call)).toEqual(['sharing', 'setSharing']);
    expect(templates[1]).toEqual({
      call: 'setSharing',
      id: templateId,
      body: { level: 'named', viewers: ['mira@team.example'] },
    });
    expect(requests.filter((request) => request.call === 'sharing')).toHaveLength(2);
  });

  test('says ask its owner when the template is not yours', async ({ mount, page }) => {
    const warning = { ...playbookSharing.templateWarning, canShareTemplate: false };
    const templates = await stubTemplatesApi(page);
    await stubPlaybooksApi(page, {
      sharing: { json: { ...playbookSharing, templateWarning: warning } },
    });
    await mount(<PlaybookShareDialogHarness playbookId={id} />);
    const dialog = await open(page);

    await expect(dialog).toContainText('Ask its owner to share it.');
    await expect(dialog.getByRole('button', { name: /with them too/ })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Leave it' })).toHaveCount(0);
    expect(templates).toHaveLength(0);
  });

  test('keeps a link template at link when sharing it too', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { sharing: [{ json: playbookSharing }, { json: clean }] });
    const templates = await stubTemplatesApi(page, {
      sharing: { json: { level: 'link', viewers: ['kai@team.example'], link: 'x' } },
    });
    await mount(<PlaybookShareDialogHarness playbookId={id} />);
    const dialog = await open(page);
    await dialog.getByRole('button', { name: 'Share Team updates with them too' }).click();
    await expect(page.getByTestId('playbook-template-warning')).toHaveCount(0);
    expect(templates.find((request) => request.call === 'setSharing')?.body).toEqual({
      level: 'link',
      viewers: ['kai@team.example', 'mira@team.example'],
    });
  });

  test('screenshot: playbook share dialog', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { sharing: { json: playbookSharing } });
    await mount(<PlaybookShareDialogHarness playbookId={id} />);
    const dialog = await open(page);
    await expect(dialog.getByTestId('playbook-template-warning')).toBeVisible();
    await expect(dialog).toHaveScreenshot('playbook-share-dialog.png');
  });
});
