import { PLAYBOOKS_TEST_IDS } from './testIds';
import { test, expect } from '@playwright/experimental-ct-react';
import { looks } from '../test-support/fixtures/screens';
import { playbooks } from '../test-support/fixtures/playbooks';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { PlaybooksPageHarness } from './list/testing/PlaybooksPageHarness';
import type { PlaybooksView } from './types';

const [shared] = playbooks.sharedWithMe;
const [published] = playbooks.public;
const [own] = playbooks.mine;
const view = (groups: Partial<PlaybooksView>) => ({
  list: { json: { mine: [], sharedWithMe: [], public: [], notice: null, ...groups } },
});

test.describe('PlaybooksPage', () => {
  test('lists yours, shared and public', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(5);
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
    await expect(page.getByRole('columnheader', { name: 'Sharing' })).toBeVisible();
  });

  test('a template the person can use shows its accent colour', async ({ mount, page }) => {
    const fallback = { ...looks.templates[0], isDefault: true, lockedPalette: null };
    await stubPlaybooksApi(page, { looks: { json: { ...looks, templates: [fallback] } } });
    await mount(<PlaybooksPageHarness />);
    // The row that names no template gets the default's; one the person can't use gets none.
    const quarterly = page.locator('[data-playbook-id="pbk_Bq7mXr2Vc9Hd"]');
    await expect(quarterly.getByTestId(PLAYBOOKS_TEST_IDS.templateSwatch)).toHaveCSS(
      'background-color',
      'rgb(47, 91, 234)',
    );
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.templateSwatch)).toHaveCount(1);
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
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(5);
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
      list: { status: 200, json: { mine: [], public: [], sharedWithMe: [], notice: null } },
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
    ['empty', { status: 200, json: { mine: [], public: [], sharedWithMe: [], notice: null } }],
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
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(5);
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
          sharedWithMe: [],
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
  await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(5);
  await expect(page).toHaveScreenshot('playbooks-list-with-parts.png');
});

test.describe('PlaybooksPage shared with you', () => {
  const alone: { label: string; testId: string; rows: Partial<PlaybooksView> }[] = [
    { label: 'Yours', testId: PLAYBOOKS_TEST_IDS.groupMine, rows: { mine: [own] } },
    {
      label: 'Shared with you',
      testId: PLAYBOOKS_TEST_IDS.groupShared,
      rows: { sharedWithMe: [shared] },
    },
    { label: 'Public', testId: PLAYBOOKS_TEST_IDS.groupPublic, rows: { public: [published] } },
  ];
  for (const { label, testId, rows } of alone) {
    test(`draws ${label} alone, with no empty state`, async ({ mount, page }) => {
      await stubPlaybooksApi(page, view(rows));
      await mount(<PlaybooksPageHarness />);
      await expect(page.getByTestId(testId).getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(1);
      await expect(page.getByTestId(testId)).toContainText(label);
      await expect(page.locator('tbody')).toHaveCount(1);
      await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.empty)).toHaveCount(0);
    });
  }

  test('draws the three groups in the order yours, shared, public', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const groups = page.locator('tbody');
    await expect(groups).toHaveCount(3);
    await expect(groups.nth(0)).toHaveAttribute('data-testid', PLAYBOOKS_TEST_IDS.groupMine);
    await expect(groups.nth(1)).toHaveAttribute('data-testid', PLAYBOOKS_TEST_IDS.groupShared);
    await expect(groups.nth(2)).toHaveAttribute('data-testid', PLAYBOOKS_TEST_IDS.groupPublic);
  });

  for (const { canEdit, action, access } of [
    { canEdit: false, action: 'View', access: 'Can view' },
    { canEdit: true, action: 'Edit', access: 'Can edit' },
  ]) {
    test(`a shared row to ${action} through a team`, async ({ mount, page }) => {
      await stubPlaybooksApi(page, view({ sharedWithMe: [{ ...shared, canEdit }] }));
      await mount(<PlaybooksPageHarness />);
      const row = page.getByTestId(PLAYBOOKS_TEST_IDS.row);
      await expect(row).toContainText('by Alex Chen');
      await expect(row.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText(
        'Through Payments platform',
      );
      await expect(row.getByTestId(PLAYBOOKS_TEST_IDS.rowAccess)).toHaveText(access);
      await expect(row.getByTestId(PLAYBOOKS_TEST_IDS.rowOpen)).toHaveAccessibleName(
        `${action} Launch review`,
      );
      await expect(row.getByRole('button', { name: 'Duplicate Launch review' })).toBeVisible();
    });
  }

  test('a row shared by email says so', async ({ mount, page }) => {
    await stubPlaybooksApi(page, view({ sharedWithMe: [{ ...shared, through: null }] }));
    await mount(<PlaybooksPageHarness />);
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText('Shared with you');
  });

  test('a public playbook everyone can edit is edited, and can still be copied', async ({
    mount,
    page,
  }) => {
    const open = { ...published, canEdit: true, everyoneCanEdit: true };
    await stubPlaybooksApi(page, view({ public: [open] }));
    await mount(<PlaybooksPageHarness />);
    const row = page.getByTestId(PLAYBOOKS_TEST_IDS.row);
    await expect(row.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText('Public');
    await expect(row.getByTestId(PLAYBOOKS_TEST_IDS.rowAccess)).toHaveText('Can edit');
    await expect(row.getByRole('link', { name: 'Edit Project kickoff' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Duplicate Project kickoff' })).toBeVisible();
  });

  for (const { visibility, everyoneCanEdit, says } of [
    { visibility: 'named', everyoneCanEdit: false, says: '1 team and 2 people' },
    { visibility: 'public', everyoneCanEdit: true, says: 'Public · everyone can edit' },
  ] as const) {
    test(`your own row says ${says}`, async ({ mount, page }) => {
      await stubPlaybooksApi(
        page,
        view({ mine: [{ ...own, through: null, visibility, everyoneCanEdit }] }),
      );
      await mount(<PlaybooksPageHarness />);
      await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.rowVisibility)).toHaveText(says);
      await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.rowAccess)).toHaveCount(0);
      await expect(page.getByRole('button', { name: /Duplicate/ })).toHaveCount(0);
    });
  }

  test('words the missing tag for who is reading', async ({ mount, page }) => {
    const parts = { ...own.parts, missing: 1 };
    await stubPlaybooksApi(
      page,
      view({
        mine: [{ ...own, parts }],
        sharedWithMe: [{ ...shared, parts }],
        public: [{ ...published, parts }],
      }),
    );
    await mount(<PlaybooksPageHarness />);
    const tag = (testId: string) =>
      page.getByTestId(testId).getByTestId(PLAYBOOKS_TEST_IDS.rowMissing);
    const other = "A page in this playbook can't be opened by you. Runs skip it.";
    await expect(tag(PLAYBOOKS_TEST_IDS.groupMine)).toHaveAttribute(
      'title',
      'A page in this playbook is private or deleted. Runs skip it.',
    );
    await expect(tag(PLAYBOOKS_TEST_IDS.groupShared)).toHaveAttribute('title', other);
    await expect(tag(PLAYBOOKS_TEST_IDS.groupPublic)).toHaveAttribute('title', other);
  });

  test('searches all three groups', async ({ mount, page }) => {
    await stubPlaybooksApi(page);
    await mount(<PlaybooksPageHarness />);
    const names = (testId: string) =>
      page.getByTestId(testId).getByTestId(PLAYBOOKS_TEST_IDS.rowName);
    await page.getByLabel('Search playbooks').fill('for the');
    await expect(names(PLAYBOOKS_TEST_IDS.groupMine)).toHaveText([
      'Board update',
      'Quarterly update',
    ]);
    await expect(names(PLAYBOOKS_TEST_IDS.groupShared)).toHaveText(['Launch review']);
    await expect(names(PLAYBOOKS_TEST_IDS.groupPublic)).toHaveText(['Project kickoff']);
    await page.getByLabel('Search playbooks').fill('launch');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(1);
    await expect(page.getByText('No playbooks match')).toHaveCount(0);
  });
});

test('screenshot: playbooks list shared with you', async ({ mount, page }) => {
  await stubPlaybooksApi(
    page,
    view({
      mine: [own],
      sharedWithMe: [{ ...shared, canEdit: false, parts: { ...shared.parts, missing: 1 } }],
      public: [{ ...published, canEdit: true, everyoneCanEdit: true }],
    }),
  );
  await mount(<PlaybooksPageHarness />);
  await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.row)).toHaveCount(3);
  await expect(page).toHaveScreenshot('playbooks-list-shared-with-you.png');
});
