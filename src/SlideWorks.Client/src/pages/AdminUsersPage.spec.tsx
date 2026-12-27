import { test, expect } from '@playwright/experimental-ct-react';
import type { AdminUsersView } from '../api/types';
import { HistoryButtons } from '../test-support/HistoryButtons';
import { LocationProbe } from '../test-support/LocationProbe';
import { adminUsers } from '../test-support/fixtures/screens';
import { PendingHandlerSilenced } from '../test-support/PendingHandlerSilenced';
import { stubApi } from '../test-support/stubApi';
import { AdminUsersPage } from './AdminUsersPage';
import { gate } from '../test-support/gate';
import { expectTouchSize } from '../test-support/phone';

const route = { hooksConfig: { route: '/admin/users' } };
const [pat, ada, sam, mira] = adminUsers.users;

const row = (page: import('playwright/test').Page, id: string) =>
  page.locator(`[data-user-id="${id}"]`);

test('lists pending first with approve and reject', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  await mount(<AdminUsersPage />, route);

  const rows = page.getByTestId('admin-user-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0).getByTestId('admin-user-name')).toHaveText('Pat Lindqvist');
  await expect(rows.nth(0).getByTestId('admin-user-email')).toHaveText('pat@pending.example');
  await expect(rows.nth(0).getByTestId('admin-user-access')).toHaveText('pending');
  await expect(rows.nth(0).getByTestId('admin-approve')).toBeVisible();
  await expect(rows.nth(0).getByTestId('admin-reject')).toBeVisible();
  await expect(rows.nth(3).getByTestId('admin-user-name')).toHaveText('Mira Okafor');
  await expect(page.getByTestId('admin-pending-count')).toHaveText('1 waiting');
});

test("shows each person's avatar: their picture, else their initials", async ({ mount, page }) => {
  const view: AdminUsersView = {
    ...adminUsers,
    users: [pat, { ...ada, avatar: { ...ada.avatar, pictureUrl: null } }],
  };
  await stubApi(page, { '/api/admin/users': { json: view } });
  await mount(<AdminUsersPage />, route);

  await expect(row(page, pat.id).getByTestId('admin-user-avatar-picture')).toHaveAttribute(
    'src',
    pat.avatar.pictureUrl!,
  );
  await expect(row(page, pat.id).getByTestId('admin-user-avatar-initials')).toHaveCount(0);
  await expect(row(page, ada.id).getByTestId('admin-user-avatar-initials')).toHaveText('AB');
  await expect(row(page, ada.id).getByTestId('admin-user-avatar-picture')).toHaveCount(0);
});

test('shows the right buttons for each access state', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  await mount(<AdminUsersPage />, route);

  const buttons = async (id: string) =>
    row(page, id)
      .getByRole('button')
      .evaluateAll((all) => all.map((button) => button.textContent));

  await expect(row(page, pat.id)).toBeVisible();
  expect(await buttons(pat.id)).toEqual(['Approve', 'Reject']);
  expect(await buttons(ada.id)).toEqual(['Remove admin', 'Revoke']);
  expect(await buttons(sam.id)).toEqual(['Make admin', 'Revoke']);
  expect(await buttons(mira.id)).toEqual(['Approve']);
});

test('pending rows say when requested and decided rows say who decided', async ({
  mount,
  page,
}) => {
  const view: AdminUsersView = {
    ...adminUsers,
    users: [{ ...pat, changedLabel: null, changedBy: null }, { ...sam, changedBy: null }, mira],
  };
  await stubApi(page, { '/api/admin/users': { json: view } });
  await mount(<AdminUsersPage />, route);

  await expect(row(page, pat.id).getByTestId('admin-user-when')).toHaveText('requested 2 min ago');
  await expect(row(page, sam.id).getByTestId('admin-user-when')).toHaveText('Yesterday');
  await expect(row(page, mira.id).getByTestId('admin-user-when')).toHaveText(
    '1 h ago by Ada Brooks',
  );
});

test('approve replaces the view', async ({ mount, page }) => {
  const approved: AdminUsersView = {
    ...adminUsers,
    pendingCount: 0,
    adminCount: 1,
    users: [{ ...ada }, { ...pat, access: 'approved' }, sam, mira],
  };
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  const posts: { method: string; body: string | null }[] = [];
  let lists = 0;
  await page.route('**/api/admin/users', (route) => {
    lists += 1;
    return route.fulfill({ json: adminUsers });
  });
  await page.route(`**/api/admin/users/${pat.id}/approve`, (route) => {
    posts.push({ method: route.request().method(), body: route.request().postData() });
    return route.fulfill({ json: approved });
  });
  await mount(<AdminUsersPage />, route);

  await row(page, pat.id).getByTestId('admin-approve').click();

  await expect(page.getByTestId('admin-pending-count')).toHaveText('0 waiting');
  await expect(page.getByTestId('admin-pending-count')).toHaveClass(/pill-neutral/);
  await expect(page.getByTestId('admin-user-row').nth(0).getByTestId('admin-user-name')).toHaveText(
    'Ada Brooks (you)',
  );
  await expect(row(page, pat.id).getByTestId('admin-user-access')).toHaveText('approved');
  expect(posts).toEqual([{ method: 'POST', body: null }]);
  expect(lists).toBe(1);
  await expect(row(page, pat.id).getByTestId('admin-make-admin')).toBeFocused();
});

for (const [status, message] of [
  [409, "The last admin can't be removed"],
  [404, 'User not found'],
] as const) {
  test(`${status} shows the server message on the row`, async ({ mount, page }) => {
    await stubApi(page, { '/api/admin/users': { json: adminUsers } });
    await page.route(`**/api/admin/users/${ada.id}/remove-admin`, (route) =>
      route.fulfill({ status, json: { error: message } }),
    );
    await mount(<AdminUsersPage />, route);

    await row(page, ada.id).getByTestId('admin-remove-admin').click();

    await expect(row(page, ada.id).getByTestId('admin-user-error')).toHaveText(message);
    await expect(page.getByTestId('admin-user-row')).toHaveCount(4);
    await expect(row(page, sam.id).getByTestId('admin-user-error')).toHaveCount(0);
    await expect(row(page, ada.id).getByTestId('admin-remove-admin')).toBeFocused();
  });
}

test('revoke asks to confirm', async ({ mount, page }) => {
  const revoked: AdminUsersView = {
    ...adminUsers,
    users: [pat, ada, { ...sam, access: 'rejected' }, mira],
  };
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  const posts: string[] = [];
  await page.route(`**/api/admin/users/${sam.id}/revoke`, (route) => {
    posts.push(route.request().method());
    return route.fulfill({ json: revoked });
  });
  await mount(<AdminUsersPage />, route);

  await row(page, sam.id).getByTestId('admin-revoke').click();
  await expect(row(page, sam.id)).toContainText(`Revoke ${sam.name}'s access?`);
  await expect(row(page, sam.id).getByTestId('admin-revoke-cancel')).toBeFocused();
  expect(posts).toEqual([]);

  await row(page, sam.id).getByTestId('admin-revoke-cancel').click();
  await expect(row(page, sam.id).getByTestId('admin-revoke')).toBeFocused();
  expect(posts).toEqual([]);

  await row(page, sam.id).getByTestId('admin-revoke').click();
  await expect(row(page, sam.id).getByTestId('admin-revoke-confirm')).toHaveClass(/\bbtn-danger\b/);
  await row(page, sam.id).getByTestId('admin-revoke-confirm').click();
  await expect(row(page, sam.id).getByTestId('admin-user-access')).toHaveText('rejected');
  await expect(row(page, sam.id).getByTestId('admin-approve')).toBeFocused();
  expect(posts).toEqual(['POST']);
});

test('every row is disabled while an action is in flight', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  const held = gate();
  await page.route(`**/api/admin/users/${pat.id}/approve`, async (route) => {
    await held.opened;
    await route.fulfill({ json: adminUsers });
  });
  await mount(<AdminUsersPage />, route);

  await row(page, pat.id).getByTestId('admin-approve').click();
  await expect(row(page, sam.id).getByTestId('admin-make-admin')).toBeDisabled();
  await expect(row(page, mira.id).getByTestId('admin-approve')).toBeDisabled();
  held.release();
  await expect(row(page, sam.id).getByTestId('admin-make-admin')).toBeEnabled();
});

test('buttons name the person', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  await mount(<AdminUsersPage />, route);

  await expect(page.getByRole('button', { name: 'Approve Pat Lindqvist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Make admin Sam Rivera' })).toBeVisible();
});

test('a pending_approval 403 is not the admins only page', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/admin/users': { status: 403, json: { error: 'pending_approval' } },
  });
  await mount(<PendingHandlerSilenced />, route);

  await expect(page.getByTestId('admin-users-error')).toHaveText('pending_approval');
  await expect(page.getByRole('heading', { name: 'Admins only' })).toHaveCount(0);
});

test('non-admin sees admins only', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { status: 403, json: { error: 'Admins only' } } });
  await mount(<AdminUsersPage />, route);

  await expect(page.getByRole('heading', { name: 'Admins only' })).toBeVisible();
  await expect(page.getByTestId('admin-users-error')).toHaveText('Admins only');
  await expect(page.getByTestId('admin-user-row')).toHaveCount(0);
});

test('network failure shows the message', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': 'network-down' });
  await mount(<AdminUsersPage />, route);

  await expect(page.getByTestId('admin-users-error')).toHaveText("Can't reach SlideWorks");
});

// 120 made-up people, the first two waiting, answered 50 at a time as the API does. `reads` and `posts` hold the
// query strings asked for.
const CROWD = Array.from({ length: 120 }, (_, i) => {
  const n = String(i + 1).padStart(3, '0');
  return {
    ...(i < 2 ? pat : sam),
    id: `00000000-0000-4000-8000-000000000${n}`,
    name: `Person ${n}`,
    email: `person${n}@example.com`,
  };
});

function answer(url: URL, everyone: AdminUsersView['users']): AdminUsersView {
  const q = (url.searchParams.get('q') ?? '').toLowerCase();
  const found = everyone.filter((u) => u.name.toLowerCase().includes(q));
  const last = Math.max(1, Math.ceil(found.length / 50));
  const shown = Math.min(Number(url.searchParams.get('page') ?? 1), last);
  return {
    users: found.slice((shown - 1) * 50, shown * 50),
    pendingCount: everyone.filter((u) => u.access === 'pending').length,
    adminCount: 1,
    total: found.length,
    page: shown,
    pageSize: 50,
  };
}

async function serve(page: import('playwright/test').Page, everyone = CROWD) {
  const reads: string[] = [];
  await stubApi(page, {});
  await page.route(
    (url) => url.pathname === '/api/admin/users',
    (route) => {
      const url = new URL(route.request().url());
      reads.push(url.search);
      return route.fulfill({ json: answer(url, everyone) });
    },
  );
  return reads;
}

const at = (path: string) => ({ hooksConfig: { route: path } });
const screen = (
  <LocationProbe>
    <HistoryButtons />
    <AdminUsersPage />
  </LocationProbe>
);

test('turns pages with a range, and Back returns', async ({ mount, page }) => {
  const reads = await serve(page);
  await mount(screen, at('/admin/users'));
  const range = page.getByTestId('admin-users-range');
  const previous = page.getByTestId('admin-users-previous');
  const next = page.getByTestId('admin-users-next');
  const location = page.getByTestId('location');

  await expect(range).toHaveText('1–50 of 120');
  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);
  await expect(previous).toHaveAttribute('aria-disabled', 'true');
  await next.click();
  await expect(range).toHaveText('51–100 of 120');
  await expect(location).toHaveText('/admin/users?page=2');
  await next.click();
  await expect(range).toHaveText('101–120 of 120');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toBeFocused();
  await expect(page.getByTestId('admin-users-status')).toHaveText('Showing 101–120 of 120 people');
  await page.getByTestId('history-back').click();
  await expect(range).toHaveText('51–100 of 120');
  await previous.click();
  await expect(location).toHaveText('/admin/users');
  expect(reads).toContain('?page=3');
});

test('has no pager when everyone fits on one page', async ({ mount, page }) => {
  await serve(page, CROWD.slice(0, 50));
  await mount(screen, at('/admin/users'));

  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);
  await expect(page.getByTestId('admin-users-next')).toHaveCount(0);
  await expect(page.getByTestId('admin-users-status')).toHaveText('50 people');
});

test('searches once typing pauses, trimmed, from page 1', async ({ mount, page }) => {
  await page.clock.install();
  const reads = await serve(page);
  await mount(screen, at('/admin/users?page=2'));
  const box = page.getByRole('searchbox', { name: 'Search people by name or email' });
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');

  await box.fill(' Person 0');
  await page.clock.runFor(200);
  await box.fill(' Person 00 ');
  await page.clock.runFor(200);
  expect(reads).toEqual(['?page=2']);
  await page.clock.runFor(200);

  await expect(page.getByTestId('admin-user-row')).toHaveCount(9);
  await expect(page.getByTestId('location')).toHaveText('/admin/users?q=Person+00');
  await expect(page.getByTestId('admin-users-status')).toHaveText('9 people');
  await expect(box).toHaveValue(' Person 00 ');
  await expect(page.getByTestId('admin-pending-count')).toHaveText('2 waiting');
  expect(reads).toEqual(['?page=2', '?q=Person+00']);
  await page.getByTestId('history-back').click();
  await expect(box).toHaveValue('');
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');
});

test('opens on the search and page in the URL', async ({ mount, page }) => {
  const reads = await serve(page);
  await mount(screen, at('/admin/users?q=person&page=3'));

  await expect(page.getByTestId('admin-users-search')).toHaveValue('person');
  await expect(page.getByTestId('admin-users-range')).toHaveText('101–120 of 120');
  expect(reads).toEqual(['?q=person&page=3']);
});

for (const [asked, shown] of [
  ['?page=9', '?page=3'],
  ['?page=two', ''],
]) {
  test(`corrects the URL ${asked}`, async ({ mount, page }) => {
    await serve(page);
    await mount(screen, at(`/admin/users${asked}`));

    await expect(page.getByTestId('location')).toHaveText(`/admin/users${shown}`);
    await expect(page.getByTestId('admin-user-row').first()).toBeVisible();
  });
}

test('keeps the old rows, unusable, while the next page loads', async ({ mount, page }) => {
  await serve(page);
  const held = gate();
  await page.route(
    (url) => url.search === '?page=2',
    async (route) => {
      await held.opened;
      await route.fallback();
    },
  );
  await mount(screen, at('/admin/users'));
  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);

  await page.getByTestId('admin-users-next').click();

  await expect(page.getByTestId('location')).toHaveText('/admin/users?page=2');
  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);
  await expect(page.getByTestId('admin-users-range')).toHaveText('1–50 of 120');
  await expect(page.getByTestId('admin-approve').first()).toBeDisabled();
  held.release();
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');
});

test('ignores the answer to an earlier search', async ({ mount, page }) => {
  await serve(page);
  const held = gate();
  let late = false;
  await page.route(
    (url) => url.search === '?q=Person+1',
    async (route) => {
      await held.opened;
      await route.fallback();
      late = true;
    },
  );
  await mount(screen, at('/admin/users'));
  const box = page.getByTestId('admin-users-search');
  const asked = page.waitForRequest((request) => request.url().endsWith('?q=Person+1'));
  await box.fill('Person 1');
  await asked;

  await box.fill('Person 007');
  await expect(page.getByTestId('admin-user-row')).toHaveCount(1);
  held.release();
  await expect.poll(() => late).toBe(true);

  await expect(page.getByTestId('admin-user-name')).toHaveText('Person 007');
});

test('says when nothing matches and clears the search', async ({ mount, page }) => {
  await serve(page);
  await mount(screen, at('/admin/users?q=nobody'));

  await expect(page.getByTestId('admin-users-empty')).toContainText('No people match “nobody”.');
  await expect(page.getByTestId('admin-users-status')).toHaveText('No people match “nobody”');
  await expect(page.getByTestId('admin-users-table')).toHaveCount(0);
  await expect(page.getByTestId('admin-pending-count')).toHaveText('2 waiting');
  await page.getByRole('button', { name: 'Clear search' }).click();

  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);
  await expect(page.getByTestId('admin-users-search')).toBeFocused();
  await expect(page.getByTestId('admin-users-search')).toHaveValue('');
  await expect(page.getByTestId('location')).toHaveText('/admin/users');
});

test('a failed page load says so, keeps the rows and can be retried', async ({ mount, page }) => {
  await serve(page);
  let fail = true;
  await page.route(
    (url) => url.search === '?page=2',
    (route) => (fail ? route.abort('connectionrefused') : route.fallback()),
  );
  await mount(screen, at('/admin/users'));
  await page.getByTestId('admin-users-next').click();

  await expect(page.getByTestId('admin-users-error')).toHaveText("Can't reach SlideWorks");
  await expect(page.getByTestId('admin-user-row')).toHaveCount(50);
  fail = false;
  await page.getByTestId('admin-users-retry').click();

  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');
  await expect(page.getByTestId('admin-users-error')).toHaveCount(0);
});

test('acting on a row on page 2 stays on that page and search', async ({ mount, page }) => {
  await serve(page);
  const target = CROWD[60];
  const posts: string[] = [];
  await page.route(
    (url) => url.pathname === `/api/admin/users/${target.id}/make-admin`,
    (route) => {
      const url = new URL(route.request().url());
      posts.push(url.search);
      const changed = CROWD.map((u) => (u.id === target.id ? { ...u, isAdmin: true } : u));
      return route.fulfill({ json: answer(url, changed) });
    },
  );
  await mount(screen, at('/admin/users?q=Person&page=2'));

  await row(page, target.id).getByTestId('admin-make-admin').click();

  await expect(row(page, target.id).getByTestId('admin-remove-admin')).toBeFocused();
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');
  await expect(page.getByTestId('location')).toHaveText('/admin/users?q=Person&page=2');
  expect(posts).toEqual(['?q=Person&page=2']);
});

test('when the person leaves the page, focus goes to the row in their place', async ({
  mount,
  page,
}) => {
  const everyone = CROWD.slice(0, 51);
  await serve(page, everyone);
  const target = everyone[50];
  await page.route(
    (url) => url.pathname === `/api/admin/users/${target.id}/make-admin`,
    (route) => {
      // The list is now one page shorter, without them.
      const url = new URL(route.request().url());
      return route.fulfill({ json: answer(url, everyone.slice(0, 50)) });
    },
  );
  await mount(screen, at('/admin/users?page=2'));

  await row(page, target.id).getByTestId('admin-make-admin').click();

  await expect(row(page, everyone[0].id)).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText('/admin/users');
});

test('an action that answers after the page turned reads the new page', async ({ mount, page }) => {
  const reads = await serve(page);
  const held = gate();
  await page.route(
    (url) => url.pathname === `/api/admin/users/${CROWD[0].id}/approve`,
    async (route) => {
      await held.opened;
      await route.fulfill({ json: answer(new URL(route.request().url()), CROWD) });
    },
  );
  await mount(screen, at('/admin/users'));
  await row(page, CROWD[0].id).getByTestId('admin-approve').click();
  await page.getByTestId('admin-users-next').click();
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');

  held.release();

  await expect.poll(() => reads).toEqual(['', '?page=2', '?page=2']);
  await expect(page.getByTestId('admin-users-range')).toHaveText('51–100 of 120');
  await expect(page.getByTestId('admin-users-next')).toBeFocused();
});

test('admin users page matches its screenshot', async ({ mount, page }) => {
  await stubApi(page, { '/api/admin/users': { json: adminUsers } });
  await page.route('https://slideworks.example/**', (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await mount(<AdminUsersPage />, route);
  await expect(page.getByTestId('admin-user-row')).toHaveCount(4);

  await expect(page.getByTestId('admin-users-page')).toHaveScreenshot('admin-users-page.png');
});

test.describe('on a touch tablet', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });

  test('Pager_OnATouchTablet_ShouldKeepFingerSizedButtons', async ({ mount, page }) => {
    await serve(page);
    await mount(screen, at('/admin/users'));

    for (const testId of ['admin-users-previous', 'admin-users-next']) {
      await expectTouchSize(page.getByTestId(testId));
    }
  });
});
