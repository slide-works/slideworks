import { test, expect } from '@playwright/experimental-ct-react';
import { me } from '../test-support/fixtures/screens';
import { PHONE, expectNoSidewaysScroll, fontsLoaded } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { AdminSubNav } from './AdminSubNav';

const nav = (page: import('playwright/test').Page) =>
  page.getByRole('navigation', { name: 'Admin' });

test('sub-nav marks the current page and shows waiting count', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 2 } } });
  await mount(<AdminSubNav />, { hooksConfig: { route: '/admin/translations' } });

  const people = nav(page).getByRole('link', { name: 'People (2 waiting)' });
  const translations = nav(page).getByRole('link', { name: 'Translations' });
  await expect(people).toHaveAttribute('href', '/admin/users');
  await expect(people).not.toHaveAttribute('aria-current');
  await expect(translations).toHaveAttribute('href', '/admin/translations');
  await expect(translations).toHaveAttribute('aria-current', 'page');
});

test('sub-nav on the people page marks People and leaves the count off when nobody waits', async ({
  mount,
  page,
}) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 0 } } });
  await mount(<AdminSubNav />, { hooksConfig: { route: '/admin/users' } });

  await expect(nav(page).getByRole('link')).toHaveText([
    'People',
    'Translations',
    'Team directory',
    'Backups',
    'Usage counts',
  ]);
  await expect(nav(page).getByRole('link', { name: 'People' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(nav(page).getByRole('link', { name: 'Translations' })).not.toHaveAttribute(
    'aria-current',
  );
});

test('AdminSubNav_WhenOnTheTeamDirectory_ShouldMarkItsLinkOnly', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 0 } } });
  await mount(<AdminSubNav />, { hooksConfig: { route: '/admin/directory' } });

  const directory = nav(page).getByRole('link', { name: 'Team directory' });
  await expect(directory).toHaveAttribute('href', '/admin/directory');
  await expect(directory).toHaveAttribute('aria-current', 'page');
  await expect(nav(page).locator('[aria-current]')).toHaveCount(1);
});

test('AdminSubNav_WhenOnBackups_ShouldMarkItsLinkOnly', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 0 } } });
  await mount(<AdminSubNav />, { hooksConfig: { route: '/admin/backups' } });

  const backups = nav(page).getByRole('link', { name: 'Backups' });
  await expect(backups).toHaveAttribute('href', '/admin/backups');
  await expect(backups).toHaveAttribute('aria-current', 'page');
  await expect(nav(page).locator('[aria-current]')).toHaveCount(1);
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('AdminLinks_OnAPhone_ShouldStayOnOneRow', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 12 } } });
    // Padded, as on the admin pages.
    await mount(
      <div className="p-4">
        <AdminSubNav />
      </div>,
      { hooksConfig: { route: '/admin/directory' } },
    );
    await expect(nav(page).getByRole('link', { name: 'People (12 waiting)' })).toBeAttached();
    await fontsLoaded(page);

    const tops = await nav(page)
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    const sideways = await nav(page).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(sideways).toBeGreaterThan(0);
    await expect(nav(page).getByRole('link', { name: 'Team directory' })).toBeInViewport({
      ratio: 1,
    });
    await expectNoSidewaysScroll(page);
  });

  test('AdminLinks_WhenALinkGrowsLater_ShouldKeepTheCurrentOneInView', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 12 } } });
    await mount(
      <div className="p-4">
        <AdminSubNav />
      </div>,
      { hooksConfig: { route: '/admin/directory' } },
    );
    await fontsLoaded(page);
    const current = nav(page).getByRole('link', { name: 'Team directory' });
    await expect(current).toBeInViewport({ ratio: 1 });

    // As a web font that arrives late does.
    await nav(page)
      .getByRole('link', { name: 'Translations' })
      .evaluate((link) => (link.style.letterSpacing = '4px'));

    await expect(current).toBeInViewport({ ratio: 1 });
  });

  test('AdminLinks_WhenThePhoneIsTurnedUpright_ShouldKeepTheCurrentOneInView', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 12 } } });
    await mount(
      <div className="p-4">
        <AdminSubNav />
      </div>,
      { hooksConfig: { route: '/admin/directory' } },
    );
    await expect(nav(page).getByRole('link', { name: 'People (12 waiting)' })).toBeAttached();
    await fontsLoaded(page);
    const current = nav(page).getByRole('link', { name: 'Team directory' });
    await expect(current).toBeInViewport({ ratio: 1 });

    await page.setViewportSize({ width: 320, height: 568 });

    await expect(current).toBeInViewport({ ratio: 1 });
  });
});
