import { PLAYBOOKS_TEST_IDS } from './testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { playbooks } from '../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { PlaybooksPageHarness } from './list/testing/PlaybooksPageHarness';

test.describe('PlaybooksPage', () => {
  test('lists yours then public', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.groupMine).getByTestId(PLAYBOOKS_TEST_IDS.row),
    ).toHaveCount(3);
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.groupPublic).getByTestId(PLAYBOOKS_TEST_IDS.row),
    ).toHaveCount(1);

    const sprint = page.locator('[data-playbook-id="pbk_7Hq2xVm4Tn8K"]');
    await expect(sprint).toContainText('Sprint review');
    await expect(sprint).toContainText('sprint-review');
    await expect(sprint).toContainText('2 + 2 optional');
    await expect(sprint).toContainText('Public');
    await expect(sprint).toContainText('3 pages + own text');
    await expect(sprint.getByRole('link', { name: 'Edit Sprint review' })).toBeVisible();
    await expect(page.locator('[data-playbook-id="pbk_Bq7mXr2Vc9Hd"]')).toContainText(
      'Default template (Talk)',
    );

    const shared = page.locator('[data-playbook-id="pbk_Nw4kT8pQz2Lm"]');
    await expect(shared).toContainText('by Mira Okafor');
    await expect(shared.getByRole('link', { name: 'View Project kickoff' })).toBeVisible();
    await expect(shared.getByRole('button', { name: 'Duplicate Project kickoff' })).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.agentBanner)).toContainText(
      'A playbook pulls pages together and points at a template, so an agent can build the same kind of deck again. To run one, connect the SlideWorks MCP, then ask use the sprint-review playbook to build the deck for Sprint 10',
    );
    await expect(page.getByRole('link', { name: '+ New playbook' })).toHaveAttribute(
      'href',
      '/playbooks/new',
    );
  });

  test('list shows parts, visibility and a missing mark', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const sprint = page.locator('[data-playbook-id="pbk_7Hq2xVm4Tn8K"]');
    await expect(sprint.getByTestId(PLAYBOOKS_TEST_IDS.rowParts)).toHaveText('3 pages + own text');
    await expect(sprint.getByTestId(PLAYBOOKS_TEST_IDS.rowMissing)).toHaveText('1 missing');
    await expect(sprint.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText('Public');

    const board = page.locator('[data-playbook-id="pbk_Hd3rVc8Kq5Ws"]');
    await expect(board.getByTestId(PLAYBOOKS_TEST_IDS.rowParts)).toHaveText('own text');
    await expect(board.getByTestId(PLAYBOOKS_TEST_IDS.rowMissing)).toHaveCount(0);
    await expect(board.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText('Private');

    const kickoff = page.locator('[data-playbook-id="pbk_Nw4kT8pQz2Lm"]');
    await expect(kickoff.getByTestId(PLAYBOOKS_TEST_IDS.rowParts)).toHaveText('1 page + own text');
    await expect(page.getByRole('columnheader', { name: 'Parts' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Visibility' })).toBeVisible();
  });

  test('list groups yours and public', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const yours = page.getByTestId(PLAYBOOKS_TEST_IDS.groupMine);
    const others = page.getByTestId(PLAYBOOKS_TEST_IDS.groupPublic);
    await expect(yours).toContainText('Yours');
    await expect(others).toContainText('Public');
    await expect(yours.getByTestId(PLAYBOOKS_TEST_IDS.rowName)).toHaveText([
      'Board update',
      'Sprint review',
      'Quarterly update',
    ]);
    await expect(others.getByTestId(PLAYBOOKS_TEST_IDS.rowName)).toHaveText(['Project kickoff']);
    await expect(others).toContainText('by Mira Okafor');
  });

  test("notice shows the server's lines and Got it dismisses it", async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const notice = page.getByTestId(PLAYBOOKS_TEST_IDS.notice);
    await expect(notice.getByTestId(PLAYBOOKS_TEST_IDS.noticeLine)).toHaveText(
      playbooks.notice!.lines,
    );
    await notice.getByRole('button', { name: 'Got it' }).click();
    await expect(notice).toHaveCount(0);
    expect(requests.filter((r) => r.call === 'dismissNotice')).toHaveLength(1);
  });

  test('notice sits below the playbooks table', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const table = await page.getByRole('table', { name: 'Playbooks' }).boundingBox();
    const notice = await page.getByTestId(PLAYBOOKS_TEST_IDS.notice).boundingBox();
    expect(notice!.y).toBeGreaterThanOrEqual(table!.y + table!.height);
  });

  test('no notice when the server sends none', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { list: { status: 200, json: { ...playbooks, notice: null } } });
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.notice)).toHaveCount(0);
  });

  test('notice dismiss failure keeps the notice and says why', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      dismissNotice: { status: 500, json: { error: 'boom', message: 'Could not save that.' } },
    });
    await mount(<PlaybooksPageHarness />);
    const notice = page.getByTestId(PLAYBOOKS_TEST_IDS.notice);
    await notice.getByRole('button', { name: 'Got it' }).click();
    await expect(notice.getByTestId(PLAYBOOKS_TEST_IDS.noticeError)).toHaveText(
      'Could not save that.',
    );
    await expect(notice.getByTestId(PLAYBOOKS_TEST_IDS.noticeLine)).toHaveCount(
      playbooks.notice!.lines.length,
    );
    await expect(notice.getByRole('button', { name: 'Got it' })).toBeEnabled();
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
    const copy = { ...playbooks.public[0], id: 'pbk_Cp9zXk3Lm4Qw' };
    const requests = await stubPlaybooksApi(page, { duplicate: { status: 201, json: copy } });
    await mount(<PlaybooksPageHarness />);
    await page.getByRole('button', { name: 'Duplicate Project kickoff' }).click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pbk_Cp9zXk3Lm4Qw');
    expect(requests.filter((r) => r.call === 'duplicate').map((r) => r.id)).toEqual([
      'pbk_Nw4kT8pQz2Lm',
    ]);
  });

  test('shows the empty state with no playbooks', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      list: { status: 200, json: { mine: [], public: [], notice: null } },
    });
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.empty)).toContainText(
      'No playbooks of your own yetMake one for a deck you build again and again, such as a sprint review. If you only need one reusable prompt, make a page.',
    );
    await expect(
      page.getByTestId(PLAYBOOKS_TEST_IDS.empty).getByRole('link', { name: '+ New playbook' }),
    ).toHaveAttribute('href', '/playbooks/new');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.emptyNewPage)).toHaveAttribute(
      'href',
      '/playbooks/pages/new',
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(0);
  });

  for (const [state, list] of [
    ['loading', 'hold'],
    ['empty', { status: 200, json: { mine: [], public: [], notice: null } }],
    ['failed', { status: 500, json: { error: 'boom', message: 'The list is down.' } }],
  ] as const) {
    test(`says what a playbook is when the list is ${state}`, async ({ mount, page }) => {
      if (list === 'hold') await page.route(/\/api\/playbooks/, () => {});
      else await stubPlaybooksApi(page, { list });
      await mount(<PlaybooksPageHarness />);
      await expect(page.getByRole('heading', { name: 'Playbooks', level: 1 })).toBeVisible();
      const line = page.getByTestId(PLAYBOOKS_TEST_IDS.agentBanner);
      await expect(line).toContainText('A playbook pulls pages together and points at a template');
      await expect(line.getByRole('link', { name: 'pages' })).toHaveAttribute(
        'href',
        '/playbooks/pages',
      );
      await expect(line.getByRole('link', { name: 'template' })).toHaveAttribute(
        'href',
        '/templates',
      );
    });
  }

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
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.groupPublic)).toBeVisible();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.groupMine)).toHaveCount(0);
  });
});

for (const { files, says } of [
  { files: 0, says: null },
  { files: 1, says: '1 file' },
  { files: 2, says: '2 files' },
]) {
  test(`a playbook row whose pages bring ${files} files`, async ({ mount, page }) => {
    const [first] = playbooks.mine;
    await stubPlaybooksApi(page, {
      list: {
        json: {
          mine: [{ ...first, parts: { ...first.parts, files } }],
          public: [],
          notice: null,
        },
      },
    });
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(1);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.rowFiles)).toHaveText(
      says === null ? [] : [says],
    );
  });
}

test('screenshot: playbooks list with parts', async ({ mount, page }) => {
  await stubPlaybooksApi(page);
  await mount(<PlaybooksPageHarness />);
  await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(4);
  await expect(page).toHaveScreenshot('playbooks-list-with-parts.png');
});
