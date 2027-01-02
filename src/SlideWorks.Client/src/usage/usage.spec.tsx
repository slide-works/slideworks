import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import type { AdminUsageView, MeView } from '../api/types';
import { adminUsage, deckPage, me, meSending, profile } from '../test-support/fixtures/screens';
import { PHONE, expectNoSidewaysScroll, fontsLoaded } from '../test-support/phone';
import { LONG, openRoute } from '../test-support/phoneRoutes';
import { stubApi } from '../test-support/stubApi';
import { ADMIN_USAGE_TEST_IDS as IDS } from './testIds';

const COUNTED = 'https://counts.example/v1/findings';
const admin: MeView = { ...me, isAdmin: true, usageNotice: true };
const usagePage = { hooksConfig: { route: '/admin/usage' } };
const profilePage = { hooksConfig: { route: '/profile' } };

// Serves the usage API from `view`, and keeps what was saved: the switch's bodies, and 'notice' for its OK.
async function serve(page: Page, person: MeView, view: AdminUsageView = adminUsage) {
  const saved: unknown[] = [];
  await stubApi(page, { '/api/me': { json: person }, '/api/me/profile': { json: profile } });
  await page.route('**/api/admin/usage/notice', (call) => {
    saved.push('notice');
    return call.fulfill({ json: view });
  });
  await page.route('**/api/admin/usage', (call) => {
    if (call.request().method() === 'GET') return call.fulfill({ json: view });
    const body = call.request().postDataJSON() as { on: boolean };
    saved.push(body);
    return call.fulfill({ json: { ...view, on: body.on } });
  });
  return saved;
}

test('AdminUsagePage_WhenTurnedOff_ShouldSaveAndShowItOff', async ({ mount, page }) => {
  const saved = await serve(page, admin);
  await mount(<AppRoutes />, usagePage);
  await expect(page.getByTestId(IDS.toggle)).toBeChecked();
  await expect(page.getByTestId(IDS.page)).toContainText('https://shiplean.app/v1/findings');
  await expect(page.getByTestId(IDS.notice)).toHaveCount(0);

  await page.getByTestId(IDS.toggle).click();

  await expect(page.getByTestId(IDS.toggle)).not.toBeChecked();
  expect(saved).toEqual([{ on: false }]);
});

test('AdminUsagePage_WhenTheServersSettingIsOff_ShouldShowItOffAndLocked', async ({
  mount,
  page,
}) => {
  await serve(page, { ...admin, usageNotice: false }, { ...adminUsage, lockedOff: true });
  await mount(<AppRoutes />, usagePage);

  await expect(page.getByTestId(IDS.locked)).toContainText('Findings__Enabled');
  await expect(page.getByTestId(IDS.toggle)).not.toBeChecked();
  await expect(page.getByTestId(IDS.toggle)).toBeDisabled();
});

test('AdminUsagePage_WhenTheSaveIsRefused_ShouldStayOnAndSayWhy', async ({ mount, page }) => {
  await serve(page, admin);
  await page.route('**/api/admin/usage', (call) =>
    call.request().method() === 'PUT'
      ? call.fulfill({ status: 400, json: { error: 'Nope.' } })
      : call.fallback(),
  );
  await mount(<AppRoutes />, usagePage);

  await page.getByTestId(IDS.toggle).click();

  await expect(page.getByTestId(IDS.error)).toHaveText('Nope.');
  await expect(page.getByTestId(IDS.toggle)).toBeChecked();
});

test('UsageNotice_WhenOkIsPressed_ShouldGoAwayAndLeaveTheSwitchAlone', async ({ mount, page }) => {
  const saved = await serve(page, admin);
  await mount(<AppRoutes />, profilePage);
  await expect(
    page.getByTestId(IDS.notice).getByRole('link', { name: "See what's sent or turn it off" }),
  ).toHaveAttribute('href', '/admin/usage');

  await page.getByTestId(IDS.noticeOk).click();

  await expect(page.getByTestId(IDS.notice)).toHaveCount(0);
  expect(saved).toEqual(['notice']);
});

test('UsageNotice_WhenTheServerDoesNotAskForIt_ShouldNotShow', async ({ mount, page }) => {
  await serve(page, me);
  await mount(<AppRoutes />, profilePage);

  await expect(page.getByTestId('profile-identity-panel')).toBeVisible();
  await expect(page.getByTestId(IDS.notice)).toHaveCount(0);
});

// The real library, from the sign-in gate to the request: started with GET /api/me's person and collector.
test('Counts_WhenADeckIsExported_ShouldReachTheCollectorWithoutItsTitle', async ({
  mount,
  page,
}) => {
  const batches: string[] = [];
  await openRoute(mount, page, `/decks/${deckPage.id}`, 1280, true, async (own) => {
    await stubApi(own, {
      '/api/me': { json: { ...meSending, usage: { ...meSending.usage!, collector: COUNTED } } },
    });
    await own.route(COUNTED, (call) => {
      batches.push(call.request().postData() ?? '');
      return call.fulfill({ status: 204 });
    });
    await own.route(`**/api/decks/${deckPage.id}/pdf`, (call) =>
      call.fulfill({ contentType: 'application/pdf', body: '%PDF-1.7' }),
    );
  });
  await page.getByTestId('present-menu').click();
  await page.getByTestId('present-menu-pdf').click();
  await expect(page.getByTestId('present-menu-pdf')).toHaveCount(0);

  // Going to the background sends what waits, without the 10 seconds.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect.poll(() => batches.length).toBe(1);
  expect(JSON.parse(batches[0]!)).toMatchObject({
    app: 'SlideWorks',
    person: meSending.usage!.person,
    events: [{ name: 'deck.exported', tags: { format: 'pdf' } }],
  });
  expect(batches[0]).not.toContain(LONG);
});

test('screenshot: the usage counts page', async ({ mount, page }) => {
  await serve(page, admin);
  await mount(<AppRoutes />, usagePage);
  await expect(page.getByTestId(IDS.toggle)).toBeVisible();
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.page)).toHaveScreenshot('usage-page.png');
});

test('screenshot: the usage counts notice', async ({ mount, page }) => {
  await serve(page, admin);
  await mount(<AppRoutes />, profilePage);
  await expect(page.getByTestId(IDS.notice)).toBeVisible();
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.notice)).toHaveScreenshot('usage-notice.png');
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('UsageNotice_OnAPhone_ShouldFit', async ({ mount, page }) => {
    await serve(page, admin);
    await mount(<AppRoutes />, profilePage);
    await expect(page.getByTestId(IDS.notice)).toBeVisible();
    await fontsLoaded(page);

    await expectNoSidewaysScroll(page);
  });

  test('screenshot: the usage counts notice on a phone', async ({ mount, page }) => {
    await serve(page, admin);
    await mount(<AppRoutes />, profilePage);
    await expect(page.getByTestId(IDS.notice)).toBeVisible();
    await fontsLoaded(page);

    await expect(page.getByTestId(IDS.notice)).toHaveScreenshot('usage-notice-phone.png');
  });
});
