import { PLAYBOOKS_TEST_IDS } from './testIds';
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
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicOwner)).toHaveText(
      `By ${playbookPublic.owner}`,
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicPurpose)).toHaveText(
      playbookPublic.purpose,
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicInputs)).toContainText(
      'sprint, quarter (required); team, highlights (optional)',
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicTemplate)).toContainText('Team updates');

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

    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicPrompt)).toHaveCount(0);
    await page.getByRole('button', { name: 'View the prompt' }).click();
    const prompt = page.getByTestId(PLAYBOOKS_TEST_IDS.publicPrompt);
    await expect(prompt).toHaveText('<b>bold</b> steps');
    await expect(prompt.locator('b')).toHaveCount(0);
  });

  test('reports a failed add and stays on the page', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { use: { status: 404, json: { error: 'not_found' } } });
    await mount(<PlaybookPublicPageHarness />, route);
    await page.getByRole('button', { name: 'Add to my playbooks' }).click();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicError)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add to my playbooks' })).toBeFocused();
    await expect(page.getByTestId('location')).toHaveText(`/pb/${id}`);
  });

  test('retries a failed load', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      publicPage: [{ status: 500, json: { error: 'x' } }, { json: playbookPublic }],
    });
    await mount(<PlaybookPublicPageHarness />, route);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicMessage)).toHaveText(
      'Could not load this playbook.',
    );
    await page.getByTestId(PLAYBOOKS_TEST_IDS.publicRetry).click();
    await expect(page.getByRole('heading', { name: playbookPublic.name })).toBeVisible();
  });

  test('says private or wrong link on a 404', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { publicPage: { status: 404, json: { error: 'not_found' } } });
    await mount(<PlaybookPublicPageHarness />, route);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.publicMessage)).toHaveText(
      'This playbook is private, or the link is wrong.',
    );
  });
});
