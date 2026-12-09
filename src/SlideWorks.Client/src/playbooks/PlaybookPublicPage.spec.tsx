import { test, expect } from '@playwright/experimental-ct-react';
import { playbookPublic } from '../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { PlaybookPublicPageHarness } from './testing/PlaybookPublicPageHarness';

const id = playbookPublic.id;
const route = { hooksConfig: { route: `/pb/${id}` } };

test.describe('PlaybookPublicPage', () => {
  test('adds to my playbooks and opens it', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybookPublicPageHarness />, route);

    await expect(page.getByRole('heading', { name: playbookPublic.name })).toBeFocused();
    await expect(page.getByTestId('playbook-public-owner')).toHaveText(
      `By ${playbookPublic.owner}`,
    );
    await expect(page.getByTestId('playbook-public-purpose')).toHaveText(playbookPublic.purpose);
    await expect(page.getByTestId('playbook-public-inputs')).toContainText(
      'sprint, quarter (required); team, highlights (optional)',
    );
    await expect(page.getByTestId('playbook-public-template')).toContainText('Team updates');

    await page.getByRole('button', { name: 'Add to my playbooks' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${id}`);
    expect(requests.filter((request) => request.call === 'use')).toEqual([
      { call: 'use', id, body: null },
    ]);
  });

  test('shows the prompt on View the prompt', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      publicPage: { json: { ...playbookPublic, prompt: '<b>bold</b> steps' } },
    });
    await mount(<PlaybookPublicPageHarness />, route);

    await expect(page.getByTestId('playbook-public-prompt')).toHaveCount(0);
    await page.getByRole('button', { name: 'View the prompt' }).click();
    const prompt = page.getByTestId('playbook-public-prompt');
    await expect(prompt).toHaveText('<b>bold</b> steps');
    await expect(prompt.locator('b')).toHaveCount(0);
  });

  test('says private or wrong link on a 404', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { publicPage: { status: 404, json: { error: 'not_found' } } });
    await mount(<PlaybookPublicPageHarness />, route);
    await expect(page.getByTestId('playbook-public-message')).toHaveText(
      'This playbook is private, or the link is wrong.',
    );
  });
});
