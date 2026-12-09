import { PLAYBOOKS_TEST_IDS } from './testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { playbooks } from '../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { PlaybooksPageHarness } from './list/testing/PlaybooksPageHarness';

test.describe('PlaybooksPage', () => {
  test('lists yours then shared', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.groupMine).getByTestId(PLAYBOOKS_TEST_IDS.row),
    ).toHaveCount(3);
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.groupShared).getByTestId(PLAYBOOKS_TEST_IDS.row),
    ).toHaveCount(1);

    const sprint = page.locator('[data-playbook-id="pbk_7Hq2xVm4Tn8K"]');
    await expect(sprint).toContainText('Sprint review');
    await expect(sprint).toContainText('sprint-review');
    await expect(sprint).toContainText('2 + 2 optional');
    await expect(sprint).toContainText('Named people');
    await expect(sprint.getByRole('link', { name: 'Edit Sprint review' })).toBeVisible();
    await expect(page.locator('[data-playbook-id="pbk_Bq7mXr2Vc9Hd"]')).toContainText(
      'None. The agent picks',
    );

    const shared = page.locator('[data-playbook-id="pbk_Nw4kT8pQz2Lm"]');
    await expect(shared).toContainText('by Mira Okafor');
    await expect(shared.getByRole('link', { name: 'View Project kickoff' })).toBeVisible();
    await expect(shared.getByRole('button', { name: 'Duplicate Project kickoff' })).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.agentBanner)).toContainText(
      'Run one from your agent: connect the SlideWorks MCP, then ask use the sprint-review playbook to build the deck for Sprint 10',
    );
    await expect(page.getByRole('link', { name: '+ New playbook' })).toHaveAttribute(
      'href',
      '/playbooks/new',
    );
  });

  test('shows the amber tag for an unusable template', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    await expect(
      page
        .locator('[data-playbook-id="pbk_Nw4kT8pQz2Lm"]')
        .getByTestId(PLAYBOOKS_TEST_IDS.templateTag),
    ).toHaveText('not shared with you');
    await expect(
      page
        .locator('[data-playbook-id="pbk_Hd3rVc8Kq5Ws"]')
        .getByTestId(PLAYBOOKS_TEST_IDS.templateTag),
    ).toHaveText('archived');
    await expect(
      page
        .locator('[data-playbook-id="pbk_7Hq2xVm4Tn8K"]')
        .getByTestId(PLAYBOOKS_TEST_IDS.templateTag),
    ).toHaveCount(0);
  });

  test('duplicates a shared playbook and opens the copy', async ({ mount, page }) => {
    const copy = { ...playbooks.shared[0], id: 'pbk_Cp9zXk3Lm4Qw' };
    const requests = await stubPlaybooksApi(page, { duplicate: { status: 201, json: copy } });
    await mount(<PlaybooksPageHarness />);
    await page.getByRole('button', { name: 'Duplicate Project kickoff' }).click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pbk_Cp9zXk3Lm4Qw');
    expect(requests.filter((r) => r.call === 'duplicate').map((r) => r.id)).toEqual([
      'pbk_Nw4kT8pQz2Lm',
    ]);
  });

  test('shows the empty state with no playbooks', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { list: { status: 200, json: { mine: [], shared: [] } } });
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByText('Save how you build a deck, once')).toBeVisible();
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.empty).getByRole('link', { name: '+ New playbook' }),
    ).toHaveAttribute('href', '/playbooks/new');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(0);
  });

  test('reloads after a load failure when Retry is pressed', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      list: [
        { status: 500, json: { error: 'boom', message: 'The list is down.' } },
        { status: 200, json: playbooks },
      ],
    });
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByRole('alert')).toHaveText('The list is down.');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(requests.filter((r) => r.call === 'list')).toHaveLength(2);
  });

  test('shows the server message when Duplicate fails', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      duplicate: { status: 404, json: { error: 'not_found', message: 'That playbook is gone.' } },
    });
    await mount(<PlaybooksPageHarness />);
    await page.getByRole('button', { name: 'Duplicate Project kickoff' }).click();
    await expect(page.getByRole('alert')).toHaveText('That playbook is gone.');
    await expect(page.getByTestId('location')).toHaveText('/');
    await expect(page.getByRole('button', { name: 'Duplicate Project kickoff' })).toBeEnabled();
  });

  test('filters by purpose', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    await page.getByLabel('Search playbooks').fill('leadership team');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(1);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toContainText('Quarterly update');
    await page.getByLabel('Search playbooks').fill('kickoff');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.groupShared)).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.groupMine)).toHaveCount(0);
  });
});

test('screenshot: playbooks list', async ({ mount, page }) => {
  await stubPlaybooksApi(page);
  await mount(<PlaybooksPageHarness />);
  await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
  await expect(page).toHaveScreenshot('playbooks-list.png');
});
