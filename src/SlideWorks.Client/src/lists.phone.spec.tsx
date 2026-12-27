import { test, expect } from '@playwright/experimental-ct-react';
import { PHONE, fontsLoaded, pageWidth } from './test-support/phone';
import { inside, openRoute } from './test-support/phoneRoutes';

const LISTS = [
  { path: '/decks', row: '[data-testid="deck-row"]', link: '[data-testid="deck-title"]' },
  { path: '/templates', row: 'tr[data-template-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks', row: 'tr[data-playbook-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks/pages', row: 'tr[data-page-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/admin/users', row: '[data-testid="admin-user-row"]', link: 'button' },
];

test.describe('on a phone', () => {
  test.use(PHONE);

  for (const { path, row, link } of LISTS) {
    test(`${path} keeps each row's actions on a 360 px screen`, async ({ mount, page }) => {
      await openRoute(mount, page, path, 360);
      const action = page.locator(row).first().locator(link).first();

      await inside(action, 360);
    });
  }
});

for (const { path, row } of LISTS) {
  // Wider than a phone the table stays a table, and nothing in it is cut off.
  for (const width of [800, 1024, 1280]) {
    test(`${path} shows the whole table at ${width} px`, async ({ mount, page }) => {
      await openRoute(mount, page, path, width, false);
      await expect(page.locator(row).first()).toBeVisible();
      await fontsLoaded(page);

      await expect(page.locator(row).first()).toHaveCSS('display', 'table-row');
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      const hidden = await page
        .locator('table')
        .first()
        .evaluate((table) => table.scrollWidth - table.parentElement!.clientWidth);
      expect(hidden).toBeLessThanOrEqual(0);
    });
  }
}

test('/playbooks keeps the missing warning at 800 px, where Parts is hidden', async ({
  mount,
  page,
}) => {
  await openRoute(mount, page, '/playbooks', 800, false);

  await expect(page.getByTestId('playbook-row-missing-narrow').first()).toBeVisible();
  await expect(page.getByTestId('playbook-row-missing').first()).toBeHidden();
});

for (const path of ['/playbooks', '/decks']) {
  test(`${path} tables line up and do not scroll sideways at 768 px`, async ({ mount, page }) => {
    await openRoute(mount, page, path, 768, false);
    const tables = page.locator('table');
    await expect(tables.first()).toBeVisible();
    await fontsLoaded(page);

    for (const table of await tables.all()) {
      const { hidden, paddings } = await table.evaluate((element) => ({
        hidden: element.scrollWidth - element.parentElement!.clientWidth,
        paddings: [...element.querySelectorAll('thead th, tbody td')].map(
          (cell) => getComputedStyle(cell).paddingLeft,
        ),
      }));
      expect(hidden).toBeLessThanOrEqual(0);
      expect(new Set(paddings).size).toBe(1);
    }
  });
}

test('a hidden column label is held by its column heading', async ({ mount, page }) => {
  await openRoute(mount, page, '/playbooks', 1024, false);
  const table = page.locator('table');
  await expect(table).toBeVisible();

  // The label is positioned absolutely: its own heading has to hold it, or it sits outside the scroll box.
  const holder = await table
    .locator('thead .sr-only')
    .evaluate((label: HTMLElement) => label.offsetParent?.tagName);

  expect(holder).toBe('TH');
});
