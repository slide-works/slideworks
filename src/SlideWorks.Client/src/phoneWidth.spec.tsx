import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from './AppRoutes';
import { deckPage, decksLibrary } from './test-support/fixtures/screens';
import { playbookEditor } from './test-support/fixtures/playbooks';
import { templateEditor } from './test-support/fixtures/templates';
import { fontsLoaded, pageWidth } from './test-support/phone';
import { admin, inside, LONG, openRoute, TITLE } from './test-support/phoneRoutes';
import { stubApi } from './test-support/stubApi';

// No signed-in page may be wider than a phone, whatever the names in it (test-support/phoneRoutes.tsx).

const ROUTES = [
  { path: '/decks', ready: '[data-testid="deck-row"]' },
  { path: `/decks/${deckPage.id}`, ready: '[data-testid="deck-present"]' },
  { path: '/templates', ready: 'table[aria-label="Templates"]' },
  { path: `/templates/${templateEditor.id}/edit`, ready: '[role="tab"]' },
  { path: '/playbooks', ready: 'table[aria-label="Playbooks"]' },
  { path: '/playbooks/pages', ready: 'table[aria-label="Pages"]' },
  { path: `/playbooks/${playbookEditor.id}`, ready: 'li.panel' },
  { path: '/admin/users', ready: '[data-testid="admin-user-row"]' },
  { path: '/profile', ready: '[data-testid="profile-time-zone"]' },
  { path: '/admin/translations', ready: 'table' },
  {
    path: '/admin/translations?tab=try',
    ready: '[data-testid="admin-translations-try-tab"]',
  },
  { path: '/decks/trash', ready: '[data-testid="deleted-deck-row"]' },
];

for (const { path, ready } of ROUTES) {
  for (const width of [360, 320]) {
    test(`${path} fits a ${width} px screen`, async ({ mount, page }) => {
      await openRoute(mount, page, path, width);
      await expect(page.locator(ready).first()).toBeVisible();

      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      await inside(page.getByTestId('user-menu-button'), width);
    });
  }
}

for (const width of [360, 320]) {
  test(`the top bar fits a ${width} px screen at 200% text`, async ({ mount, page }) => {
    await openRoute(mount, page, '/decks', width);
    const home = page.getByRole('banner').getByRole('link', { name: 'SlideWorks' });
    const name = home.getByText('SlideWorks');
    await expect(name).toBeInViewport();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);

    await inside(page.getByTestId('user-menu-button'), width);
    expect(await page.getByRole('banner').evaluate((bar) => bar.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    // The mark alone, never a cut name: the name is there for screen readers only.
    await expect(home.locator('img')).toBeInViewport();
    await expect(name).toHaveCSS('width', '1px');
    await expect(home).toHaveAccessibleName('SlideWorks');
  });
}

test('the library tabs and the filter chips wrap on a 360 px screen at 200% text', async ({
  mount,
  page,
}) => {
  await openRoute(mount, page, '/playbooks/pages', 360);
  await expect(page.locator('table[aria-label="Pages"]')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await fontsLoaded(page);

  await inside(page.getByRole('navigation', { name: 'Playbooks' }).getByRole('link').last(), 360);
  await inside(page.getByRole('group', { name: 'Show' }).getByRole('button').last(), 360);
});

test('the wide top bar marks the section a page is in', async ({ mount, page }) => {
  await openRoute(mount, page, `/decks/${deckPage.id}`, 1280);
  const nav = page.getByRole('banner');

  await expect(nav.getByRole('link', { name: 'Decks' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Templates' })).not.toHaveAttribute('aria-current');
});

test('a preview marks Playbooks on a wide screen too', async ({ mount, page }) => {
  await openRoute(mount, page, '/previews/abc', 1280);

  await expect(page.getByRole('banner').getByRole('link', { name: 'Playbooks' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('a long deck title takes two lines at most', async ({ mount, page }) => {
  await openRoute(mount, page, '/decks', 1280);
  const title = page.getByTestId('deck-title').first();
  await expect(title).toBeVisible();

  const lines = await title.evaluate(
    (element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
  );

  expect(Math.round(lines)).toBeLessThanOrEqual(2);
});

// Folders, pins, a family and shared rows among own ones, with names that have nowhere to break.
const grouped = {
  ...decksLibrary,
  folders: decksLibrary.folders.map((folder) => ({ ...folder, name: LONG })),
  decks: decksLibrary.decks.map((row) => ({ ...row, title: TITLE, subtitle: LONG })),
  sharedWithMe: decksLibrary.sharedWithMe.map((row) => ({
    ...row,
    title: TITLE,
    ownerName: LONG,
    through: LONG,
  })),
};

for (const width of [360, 320]) {
  for (const text of [100, 200]) {
    test(`/decks grouped, with a family open, fits ${width} px at ${text}% text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await stubApi(page, { '/api/me': { json: admin }, '/api/decks': { json: grouped } });
      await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
      await page.addStyleTag({ content: `html { font-size: ${text}% }` });
      await fontsLoaded(page);

      await page.getByTestId('family-toggle').click();
      await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      // No title is squeezed away by the toggle and the picture beside it.
      const titles = await page
        .getByTestId('deck-title')
        .evaluateAll((all) => all.map((title) => title.getBoundingClientRect().width));
      expect(titles).toHaveLength(7);
      expect(Math.min(...titles)).toBeGreaterThan(100);
      await page.getByTestId('decks-search').fill('quarterly');
      await expect(page.getByTestId('deck-folder').first()).toBeVisible();
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);

      await page.getByTestId('row-menu-toggle').first().click();
      await inside(page.getByTestId('row-menu'), width);
    });
  }
}
