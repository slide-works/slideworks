import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { ADMIN_DIRECTORY_TEST_IDS as IDS } from '../admin/directory/testIds';
import type { AdminDirectoryView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { adminDirectory, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { AdminDirectoryPage } from './AdminDirectoryPage';

const VIEW = '/api/admin/directory';
const route = { hooksConfig: { route: '/admin/directory' } };
const admin = { ...me, isAdmin: true, pendingRequests: 0 };
const UNTIL = 'Until one works, SlideWorks uses the teams it already has.';

const good: AdminDirectoryView = {
  state: 'ok',
  name: 'Team directory',
  teams: 212,
  people: 1840,
  lastSynced: '3 h ago',
  nextSync: 'today at 18:00 UTC',
  problem: null,
  runs: [
    {
      at: '3 h ago',
      result: 'synced',
      teams: '1 added, 1 renamed',
      people: '6 added, 2 removed',
      message: null,
    },
    { at: '15 h ago', result: 'synced', teams: 'No changes', people: 'No changes', message: null },
    { at: '1 d ago', result: 'synced', teams: '1 deleted', people: '14 removed', message: null },
  ],
};

const off: AdminDirectoryView = {
  state: 'off',
  name: null,
  teams: 0,
  people: 0,
  lastSynced: null,
  nextSync: null,
  problem: null,
  runs: [],
};

const stub = (page: Page, view: AdminDirectoryView) =>
  stubApi(page, { '/api/me': { json: admin }, [VIEW]: { json: view } });

test('AdminDirectoryPage_WhenTheLastSyncWorked_ShouldShowItIsUpToDateAndItsSyncs', async ({
  mount,
  page,
}) => {
  await stub(page, good);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByRole('heading', { name: 'Team directory' })).toBeVisible();
  await expect(page.getByTestId(IDS.status)).toHaveText('Up to date');
  await expect(page.getByTestId(IDS.counts)).toHaveText('212 teams, 1,840 people');
  await expect(page.getByTestId(IDS.summary)).toHaveText(
    'Last synced 3 h ago. Next sync today at 18:00 UTC.',
  );
  const table = page.getByRole('table', { name: 'Recent syncs' });
  await expect(table.getByRole('columnheader')).toHaveText([
    'Sync',
    'Result',
    'Teams',
    'People on teams',
  ]);
  await expect(page.getByTestId(IDS.run)).toHaveCount(3);
  await expect(page.getByTestId(IDS.run).first().getByRole('cell')).toHaveText([
    '3 h ago',
    'Synced',
    '1 added, 1 renamed',
    '6 added, 2 removed',
  ]);
  await expect(page.getByTestId(IDS.run).nth(1).getByRole('cell')).toHaveText([
    '15 h ago',
    'Synced',
    'No changes',
    'No changes',
  ]);
  await expect(page.getByTestId(IDS.problem)).toHaveCount(0);
  await expect(page.getByTestId(IDS.runMessage)).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('AdminDirectoryPage_WhenTheLastSyncFailed_ShouldShowTheProblemAndKeepTheTeams', async ({
  mount,
  page,
}) => {
  await stub(page, adminDirectory);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.status)).toHaveText('Last sync failed');
  await expect(page.getByTestId(IDS.counts)).toHaveText('12 teams, 48 people');
  await expect(page.getByRole('alert')).toHaveText('The sync command ended with exit code 1.');
  await expect(page.getByTestId(IDS.summary)).toHaveText(
    `Last synced 8 hours ago. Next sync today at 18:00 UTC. ${UNTIL}`,
  );
  await expect(page.getByTestId(IDS.run).first().getByRole('cell')).toContainText([
    '2 hours ago',
    'Failed',
  ]);
  await expect(page.getByTestId(IDS.runMessage)).toHaveText([
    'The sync command ended with exit code 1.',
  ]);
  // The message sits between the failed run and the one before it.
  await expect(page.getByRole('row').nth(2)).toHaveText('The sync command ended with exit code 1.');
});

test('AdminDirectoryPage_WhenASyncWasRefusedAndNoneHasWorked_ShouldLeaveOutWhatItLacks', async ({
  mount,
  page,
}) => {
  const message = 'Refused: the script sent no teams. Nothing was changed.';
  await stub(page, {
    ...adminDirectory,
    teams: 1,
    people: 1,
    lastSynced: null,
    nextSync: null,
    problem: message,
    runs: [
      { at: '1 h ago', result: 'refused', teams: 'No changes', people: 'No changes', message },
    ],
  });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.counts)).toHaveText('1 team, 1 person');
  await expect(page.getByTestId(IDS.summary)).toHaveText(UNTIL);
  await expect(page.getByTestId(IDS.run).getByRole('cell').nth(1)).toHaveText('Refused');
});

test('AdminDirectoryPage_WhenNothingHasSynced_ShouldSayWhenTheFirstSyncIs', async ({
  mount,
  page,
}) => {
  await stub(page, { ...off, state: 'waiting', name: 'Staff list', nextSync: good.nextSync });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByRole('heading', { name: 'Staff list' })).toBeVisible();
  await expect(page.getByTestId(IDS.summary)).toHaveText(
    'Not synced yet. Next sync today at 18:00 UTC.',
  );
  await expect(page.getByTestId(IDS.status)).toHaveCount(0);
  await expect(page.getByTestId(IDS.counts)).toHaveCount(0);
  await expect(page.getByTestId(IDS.runs)).toHaveCount(0);
  // The admin row still calls the tab Team directory.
  await expect(page.getByRole('link', { name: 'Team directory' })).toBeVisible();
});

test('AdminDirectoryPage_WhenASyncIsRunning_ShouldSaySo', async ({ mount, page }) => {
  await stub(page, { ...good, state: 'running', problem: 'An older problem.' });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.summary)).toHaveText('Syncing now. Last synced 3 h ago.');
  await expect(page.getByTestId(IDS.run)).toHaveCount(3);
  await expect(page.getByTestId(IDS.status)).toHaveCount(0);
  await expect(page.getByTestId(IDS.problem)).toHaveCount(0);
});

test('AdminDirectoryPage_WhenThereIsNoSyncCommand_ShouldNotNameANextSync', async ({
  mount,
  page,
}) => {
  await stub(page, { ...good, nextSync: null });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.summary)).toHaveText('Last synced 3 h ago.');
});

test('AdminDirectoryPage_WhenTheDirectoryIsOff_ShouldSayHowToSetItUp', async ({ mount, page }) => {
  await stub(page, off);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByRole('heading', { name: 'No team directory' })).toBeVisible();
  await expect(page.getByTestId(IDS.off).getByRole('paragraph')).toHaveText(
    'People can share by email. To share with teams as well, set SLIDEWORKS_DIRECTORY_PORT and add a sync script. The self-hosting guide explains how.',
  );
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('AdminDirectoryPage_WhenNotAnAdmin_ShouldSayAdminsOnly', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [VIEW]: { status: 403, json: { error: 'Admins only' } },
  });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
  await expect(page.getByTestId(IDS.failed)).toHaveText('Admins only');
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
});

test('AdminDirectoryPage_WhenTheReadFails_ShouldSaySoAndKeepThePage', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: admin }, [VIEW]: 'network-down' });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByRole('alert')).toHaveText("Can't reach SlideWorks");
  await expect(page.getByRole('heading', { name: 'Team directory' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Admin' })).toBeVisible();
});

test('AdminDirectoryPage_WhenAMessageIsLongAtPhoneWidth_ShouldWrapItAndScrollOnlyTheSyncs', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const message = `<b>not markup</b> ${'x'.repeat(400)}`;
  await stub(page, {
    ...adminDirectory,
    problem: message,
    runs: [{ ...adminDirectory.runs[0], message }],
  });
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.problem)).toHaveText(message);
  await expect(page.getByTestId(IDS.runMessage)).toHaveText(message);
  const region = page.getByRole('region', { name: 'Recent syncs' });
  const overflow = (element: Element) => element.scrollWidth - element.clientWidth;
  expect(await region.evaluate(overflow)).toBeGreaterThan(0);
  expect(await page.locator('html').evaluate(overflow)).toBe(0);
  // The message wraps within the table instead of widening it.
  expect(
    await page.getByTestId(IDS.runs).evaluate((table) => table.getBoundingClientRect().width),
  ).toBeLessThan(600);

  // Usage counts is the last link of the admin row, so the next stop is the table.
  await page.getByRole('link', { name: 'Usage counts' }).focus();
  await page.keyboard.press('Tab');
  await expect(region).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test('the app routes /admin/directory to the team directory page', async ({ mount, page }) => {
  await stub(page, good);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.status)).toHaveText('Up to date');
});

test('screenshot: admin team directory after a good sync', async ({ mount, page }) => {
  await stub(page, good);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.run)).toHaveCount(3);
  await expect(page).toHaveScreenshot('admin-directory-ok.png', { fullPage: true });
});

test('screenshot: admin team directory after a failed sync', async ({ mount, page }) => {
  await stub(page, adminDirectory);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.run)).toHaveCount(2);
  await expect(page).toHaveScreenshot('admin-directory-failed.png', { fullPage: true });
});

test('screenshot: admin team directory not set up', async ({ mount, page }) => {
  await stub(page, off);
  await mount(<AdminDirectoryPage />, route);

  await expect(page.getByTestId(IDS.off)).toBeVisible();
  await expect(page).toHaveScreenshot('admin-directory-off.png', { fullPage: true });
});
