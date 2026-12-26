import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { pages } from '../../test-support/fixtures/pages';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PAGES_LIST_TEST_IDS as IDS } from './list/testIds';
import { PagesPageHarness } from './list/testing/PagesPageHarness';
import { PAGES_TEST_IDS } from './testIds';
import type { PageRowView } from './types';

const rowOf = (id: string) => `[data-page-id="${id}"]`;

const [sample] = pages.pages;
const row = (
  id: string,
  source: 'yours' | 'shared' | 'public',
  over: Partial<PageRowView> = {},
): PageRowView => ({
  ...sample,
  id,
  name: id,
  source,
  visibility: source === 'public' ? 'public' : 'named',
  owner: source === 'yours' ? null : 'Alex Chen',
  canEdit: source === 'yours',
  through: null,
  shared: source === 'yours' ? { people: 2, teams: 1 } : null,
  ...over,
});
const listed = (rows: PageRowView[], nextCursor: string | null = null) => ({
  json: { pages: rows, nextCursor },
});
const threeGroups = [
  row('mine', 'yours'),
  row('team', 'shared', { through: 'Payments platform', canEdit: true }),
  row('email', 'shared'),
  row('everyone', 'public'),
];

test.describe('PagesPage', () => {
  test('lists yours then public with their groups', async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(PAGES_TEST_IDS.listPage)).toBeVisible();
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await expect(page.getByTestId(IDS.groupYours).getByTestId(IDS.row)).toHaveCount(2);
    await expect(page.getByTestId(IDS.groupPublic).getByTestId(IDS.row)).toHaveCount(3);
    // Yours comes first whatever the order of the sample.
    const groups = page.locator('tbody');
    await expect(groups.first()).toHaveAttribute('data-testid', IDS.groupYours);

    const mine = page.locator(rowOf('pg_Wd5nHc7Pz2Lq'));
    await expect(mine).toContainText('Stakeholder voice');
    await expect(mine).toContainText('Private');
    await expect(mine.getByRole('link', { name: 'Edit Stakeholder voice' })).toHaveAttribute(
      'href',
      '/playbooks/pages/pg_Wd5nHc7Pz2Lq',
    );
    await expect(mine.getByRole('button', { name: /Duplicate/ })).toHaveCount(0);

    const other = page.locator(rowOf('pg_Rb8vJm4Xt6Ne'));
    await expect(other).toContainText('by Mira Okafor');
    await expect(other).toContainText('269');
    await expect(other.getByRole('link', { name: 'View House deck rules' })).toBeVisible();
    await expect(other.getByRole('button', { name: 'Duplicate House deck rules' })).toBeVisible();
    await expect(page.getByRole('link', { name: '+ New page' })).toHaveAttribute(
      'href',
      '/playbooks/pages/new',
    );
  });

  test('the chips filter by scope, and an empty scope says so', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      list: [listed(threeGroups), listed([threeGroups[0]]), listed([])],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByTestId(IDS.scope('yours')).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(1);
    expect(requests.at(-1)?.query).toEqual({ scope: 'yours' });

    await page.getByTestId(IDS.scope('public')).click();
    await expect(page.getByTestId(IDS.noMatch)).toHaveText(
      'No public pages here. Public leaves out your pages and those shared with you.',
    );
    await expect(page.getByTestId(IDS.empty)).toHaveCount(0);
  });

  test('public sharing is green with a globe, private is not', async ({ mount, page }) => {
    await stubPagesApi(page, { list: listed([threeGroups[0], threeGroups[3]]) });
    await mount(<PagesPageHarness />);
    const pill = (id: string) => page.locator(rowOf(id)).getByTestId(IDS.rowSharing);
    await expect(pill('everyone')).toHaveAttribute('data-visibility', 'public');
    await expect(pill('everyone')).toHaveClass(/pill-ok/);
    await expect(pill('everyone').locator('svg')).toBeVisible();
    await expect(pill('mine')).toHaveClass(/pill-neutral/);
  });

  test("search sends q and shows the server's rows", async ({ mount, page }) => {
    const only = { pages: [pages.pages[0]], nextCursor: null };
    const requests = await stubPagesApi(page, {
      list: [
        { status: 200, json: pages },
        { status: 200, json: only },
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await page.getByLabel('Search pages').fill('house');
    await expect(page.getByTestId(IDS.row)).toHaveCount(1);
    expect(requests.filter((r) => r.call === 'list').map((r) => r.query.q ?? '')).toEqual([
      '',
      'house',
    ]);
  });

  test('no match says so', async ({ mount, page }) => {
    await stubPagesApi(page, {
      list: [
        { status: 200, json: pages },
        { status: 200, json: { pages: [], nextCursor: null } },
      ],
    });
    await mount(<PagesPageHarness />);
    await page.getByLabel('Search pages').fill('zzz');
    await expect(page.getByTestId(IDS.noMatch)).toHaveText('No pages match “zzz”.');
  });

  test('load more appends the next page', async ({ mount, page }) => {
    const first = { pages: pages.pages.slice(0, 2), nextCursor: 'c2' };
    const second = { pages: pages.pages.slice(2), nextCursor: null };
    const requests = await stubPagesApi(page, {
      list: [
        { status: 200, json: first },
        { status: 200, json: second },
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(2);
    await page.getByTestId(IDS.loadMore).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await expect(page.getByTestId(IDS.loadMore)).toHaveCount(0);
    expect(requests.filter((r) => r.call === 'list').map((r) => r.query.cursor ?? null)).toEqual([
      null,
      'c2',
    ]);
  });

  test('the chips wrap on a narrow phone with large text', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await stubPagesApi(page);
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const chips = page.getByRole('group', { name: 'Show' });
    expect(await chips.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
  });

  test('load more keeps the chosen chip', async ({ mount, page }) => {
    const all = { pages: pages.pages, nextCursor: null };
    const first = { pages: pages.pages.slice(0, 2), nextCursor: 'c2' };
    const second = { pages: pages.pages.slice(2, 3), nextCursor: null };
    const requests = await stubPagesApi(page, {
      list: [
        { status: 200, json: all },
        { status: 200, json: first },
        { status: 200, json: second },
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await page.getByTestId(IDS.scope('yours')).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(2);
    await page.getByTestId(IDS.loadMore).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(3);
    expect(requests.filter((r) => r.call === 'list').at(-1)?.query).toEqual({
      scope: 'yours',
      cursor: 'c2',
    });
  });

  test("used in words yours and someone else's", async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PagesPageHarness />);
    const usedIn = (id: string) => page.locator(rowOf(id)).getByTestId(IDS.rowUsedIn);
    // Yours: 3 playbooks, 2 of them yours, so 1 by someone else.
    await expect(usedIn('pg_K3m9QaV2xR8t')).toHaveText('3 playbooks1 by someone else');
    // Yours with no one else using it: no second line.
    await expect(usedIn('pg_Wd5nHc7Pz2Lq')).toHaveText('2 playbooks');
    // Others': 14 playbooks, 1 of yours.
    await expect(usedIn('pg_Rb8vJm4Xt6Ne')).toHaveText('14 playbooks1 of yours');
    // Others' with none of yours: no second line.
    await expect(usedIn('pg_Hs2qYk9Dc5Vw')).toHaveText('5 playbooks');
  });

  test('one playbook is singular', async ({ mount, page }) => {
    const one = {
      pages: [{ ...pages.pages[3], usedIn: { playbooks: 1, yours: 1 } }],
      nextCursor: null,
    };
    await stubPagesApi(page, { list: { status: 200, json: one } });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.rowUsedIn)).toHaveText('1 playbook');
  });

  test('duplicate opens the copy', async ({ mount, page }) => {
    const requests = await stubPagesApi(page);
    await mount(<PagesPageHarness />);
    await page.getByRole('button', { name: 'Duplicate House deck rules' }).click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages/pg_K3m9QaV2xR8t');
    expect(requests.filter((r) => r.call === 'duplicate').map((r) => r.id)).toEqual([
      'pg_Rb8vJm4Xt6Ne',
    ]);
  });

  test('empty state offers New page', async ({ mount, page }) => {
    await stubPagesApi(page, { list: { status: 200, json: { pages: [], nextCursor: null } } });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.empty)).toContainText(
      'No pages yetWrite down a prompt you keep repeating, such as how to read your sprint data.',
    );
    await expect(page.getByTestId(IDS.empty)).toContainText(
      'Or, after an agent builds slides you like, ask it to "save that as a page".',
    );
    await expect(
      page.getByTestId(IDS.empty).getByRole('link', { name: '+ New page' }),
    ).toHaveAttribute('href', '/playbooks/pages/new');
  });

  for (const [state, list] of [
    ['loading', 'hold'],
    ['empty', { status: 200, json: { pages: [], nextCursor: null } }],
    ['failed', { status: 500, json: { message: 'The store is down.' } }],
  ] as const) {
    test(`says what a page is when the list is ${state}`, async ({ mount, page }) => {
      if (list === 'hold') await page.route(/\/api\/pages/, () => {});
      else await stubPagesApi(page, { list });
      await mount(<PagesPageHarness />);
      await expect(
        page.getByText(
          'A page is a reusable prompt that can produce one or more slides. Add it to a playbook, or ask your agent to try it.',
        ),
      ).toBeVisible();
      await expect(page.getByRole('link', { name: 'playbook', exact: true })).toHaveAttribute(
        'href',
        '/playbooks',
      );
    });
  }

  test('failed load shows the reason and Retry', async ({ mount, page }) => {
    await stubPagesApi(page, {
      list: [
        { status: 500, json: { message: 'The store is down.' } },
        { status: 200, json: pages },
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.failed)).toContainText(
      'Couldn’t load pages.'.replace('’', "'"),
    );
    await expect(page.getByTestId(IDS.failed)).toContainText('The store is down.');
    await page.getByTestId(IDS.retry).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(5);
    await expect(page.getByTestId(IDS.failed)).toHaveCount(0);
  });
});

test.describe('PagesPage races', () => {
  // Holds the answer to one query until released, over the stub's other answers.
  const hold = async (page: Page, wanted: (url: URL) => boolean, json: unknown) => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route(/\/api\/pages\?/, async (route) => {
      const url = new URL(route.request().url());
      if (!wanted(url)) return route.fallback();
      await gate;
      return route.fulfill({ status: 200, json });
    });
    return release;
  };

  test('a late answer to an older search does not replace the newer rows', async ({
    mount,
    page,
  }) => {
    const older = { pages: [pages.pages[0]], nextCursor: null };
    const newer = { pages: [pages.pages[1]], nextCursor: null };
    await stubPagesApi(page, { list: { status: 200, json: newer } });
    const release = await hold(page, (url) => url.searchParams.get('q') === 'old', older);
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(1);
    await page.getByLabel('Search pages').fill('old');
    await page.waitForRequest((r) => r.url().includes('q=old'));
    await page.getByLabel('Search pages').fill('new');
    await expect(page.locator(rowOf('pg_Hs2qYk9Dc5Vw'))).toBeVisible();
    const answered = page.waitForResponse(
      (r) => r.url().includes('q=old') || r.url().includes('cursor=c2'),
    );
    release();
    await answered;
    await expect(page.getByTestId(IDS.row)).toHaveCount(1);
    await expect(page.locator(rowOf('pg_Hs2qYk9Dc5Vw'))).toBeVisible();
  });

  test('a late Load more does not append to a newer search', async ({ mount, page }) => {
    const first = { pages: pages.pages.slice(0, 2), nextCursor: 'c2' };
    const rest = { pages: pages.pages.slice(2), nextCursor: null };
    const fresh = { pages: [pages.pages[4]], nextCursor: null };
    await stubPagesApi(page, {
      list: [
        { status: 200, json: first },
        { status: 200, json: fresh },
      ],
    });
    const release = await hold(page, (url) => url.searchParams.get('cursor') === 'c2', rest);
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(2);
    await page.getByTestId(IDS.loadMore).click();
    await page.getByLabel('Search pages').fill('stake');
    await expect(page.locator(rowOf('pg_Wd5nHc7Pz2Lq'))).toBeVisible();
    const answered = page.waitForResponse(
      (r) => r.url().includes('q=old') || r.url().includes('cursor=c2'),
    );
    release();
    await answered;
    await expect(page.getByTestId(IDS.row)).toHaveCount(1);
    await expect(page.getByTestId(IDS.loadMore)).toHaveCount(0);
  });
});

test('screenshot: pages list', async ({ mount, page }) => {
  await stubPagesApi(page);
  await mount(<PagesPageHarness />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(5);
  await expect(page).toHaveScreenshot('pages-list.png');
});

test.describe('PagesPage shared with you', () => {
  const names = (page: Page, testId: string) => page.getByTestId(testId).getByTestId(IDS.rowName);

  for (const [source, testId] of [
    ['yours', IDS.groupYours],
    ['shared', IDS.groupShared],
    ['public', IDS.groupPublic],
  ] as const) {
    test(`draws the ${source} group alone, with no empty state`, async ({ mount, page }) => {
      await stubPagesApi(page, { list: listed([row('only', source)]) });
      await mount(<PagesPageHarness />);
      await expect(names(page, testId)).toHaveText(['only']);
      await expect(page.locator('tbody')).toHaveCount(1);
      await expect(page.getByTestId(IDS.empty)).toHaveCount(0);
    });
  }

  test('draws the three groups in order, each row with how you get in', async ({ mount, page }) => {
    await stubPagesApi(page, { list: listed(threeGroups) });
    await mount(<PagesPageHarness />);
    const groups = page.locator('tbody');
    await expect(groups).toHaveCount(3);
    await expect(groups.nth(0)).toHaveAttribute('data-testid', IDS.groupYours);
    await expect(groups.nth(1)).toHaveAttribute('data-testid', IDS.groupShared);
    await expect(groups.nth(1)).toContainText('Shared with you');
    await expect(groups.nth(2)).toHaveAttribute('data-testid', IDS.groupPublic);
    await expect(page.getByTestId(IDS.rowSharing)).toHaveText([
      '1 team and 2 people',
      'Through Payments platform',
      'Shared with you',
      'Public',
    ]);
    await expect(page.locator(rowOf('mine')).getByTestId(IDS.rowAccess)).toHaveCount(0);
    await expect(page.getByTestId(IDS.rowAccess)).toHaveText(['Can edit', 'Can view', 'Can view']);

    const team = page.locator(rowOf('team'));
    await expect(team).toContainText('by Alex Chen');
    await expect(team.getByTestId(IDS.rowOpen)).toHaveAccessibleName('Edit team');
    await expect(team.getByRole('button', { name: 'Duplicate team' })).toBeVisible();
    const email = page.locator(rowOf('email'));
    await expect(email.getByTestId(IDS.rowOpen)).toHaveAccessibleName('View email');
    await expect(email.getByRole('button', { name: 'Duplicate email' })).toBeVisible();
    await expect(page.locator(rowOf('mine')).getByRole('button')).toHaveCount(0);
  });

  test("search shows the server's matches in every group", async ({ mount, page }) => {
    const requests = await stubPagesApi(page, { list: [listed([]), listed(threeGroups)] });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.empty)).toBeVisible();
    await page.getByLabel('Search pages').fill('a');
    await expect(names(page, IDS.groupYours)).toHaveText(['mine']);
    await expect(names(page, IDS.groupShared)).toHaveText(['team', 'email']);
    await expect(names(page, IDS.groupPublic)).toHaveText(['everyone']);
    expect(requests.filter((r) => r.call === 'list').at(-1)?.query).toEqual({ q: 'a' });
  });

  test('a next page that starts inside another group keeps the groups in order', async ({
    mount,
    page,
  }) => {
    await stubPagesApi(page, {
      list: [
        listed([row('mine', 'yours'), row('first', 'shared')], 'c2'),
        listed([row('second', 'shared'), row('everyone', 'public')]),
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(2);
    await page.getByTestId(IDS.loadMore).click();
    await expect(page.getByTestId(IDS.row)).toHaveCount(4);
    await expect(page.locator('tbody')).toHaveCount(3);
    await expect(names(page, IDS.groupShared)).toHaveText(['first', 'second']);
    await expect(names(page, IDS.groupPublic)).toHaveText(['everyone']);
  });

  test('a page that comes twice is drawn once, as the newer answer has it', async ({
    mount,
    page,
  }) => {
    await stubPagesApi(page, {
      list: [
        listed([row('mine', 'yours'), row('moved', 'public')], 'c2'),
        listed([row('moved', 'shared'), row('everyone', 'public')]),
      ],
    });
    await mount(<PagesPageHarness />);
    await expect(page.getByTestId(IDS.row)).toHaveCount(2);
    await page.getByTestId(IDS.loadMore).click();
    await expect(names(page, IDS.groupPublic)).toHaveText(['everyone']);
    await expect(names(page, IDS.groupShared)).toHaveText(['moved']);
    await expect(page.getByTestId(IDS.row)).toHaveCount(3);
  });
});

test('screenshot: pages list shared with you', async ({ mount, page }) => {
  await stubPagesApi(page, { list: listed(threeGroups) });
  await mount(<PagesPageHarness />);
  await expect(page.getByTestId(IDS.row)).toHaveCount(4);
  await expect(page).toHaveScreenshot('pages-list-shared-with-you.png');
});
