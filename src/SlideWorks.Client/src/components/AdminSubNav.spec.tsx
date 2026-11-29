import { test, expect } from '@playwright/experimental-ct-react';
import { me } from '../test-support/fixtures/screens';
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

  await expect(nav(page).getByRole('link')).toHaveText(['People', 'Translations']);
  await expect(nav(page).getByRole('link', { name: 'People' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(nav(page).getByRole('link', { name: 'Translations' })).not.toHaveAttribute(
    'aria-current',
  );
});
