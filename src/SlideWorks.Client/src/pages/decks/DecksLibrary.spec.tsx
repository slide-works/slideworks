import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { deckCover, decksLibrary, me, profile } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { DecksPage } from '../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const [deck] = decksLibrary.decks;
const covers = '**/api/decks/*/cover';

// Records which decks' covers are read, and answers each with the same one.
async function stubCovers(page: Page, view: DecksLibraryView = decksLibrary) {
  const asked: string[] = [];
  await stubApi(page, { '/api/decks': { json: view } });
  await page.route(covers, (request) => {
    asked.push(new URL(request.request().url()).pathname.split('/')[3]!);
    return request.fulfill({ json: deckCover });
  });
  return asked;
}

test('every row starts with its first slide, shared ones too', async ({ mount, page }) => {
  await stubCovers(page);
  await mount(<DecksPage />, route);

  const own = page.getByTestId('decks-table').getByTestId('deck-row').first();
  const picture = own.getByTestId('deck-cover');
  await expect(picture).toHaveAttribute('data-state', 'loaded');
  await expect(picture.getByTestId('slide-1')).toContainText(deckCover.title);
  await expect(picture.locator('[inert]')).toHaveCount(1);
  await expect(
    page.getByTestId('shared-row').getByTestId('deck-cover').getByTestId('slide-1'),
  ).toBeAttached();
});

test('the picture wears the deck look the cover carries', async ({ mount, page }) => {
  await stubApi(page, { '/api/decks': { json: decksLibrary } });
  const paper = '#102030';
  const look = {
    ...deckCover.look,
    palette: { ...deckCover.look.palette, tokens: { ...deckCover.look.palette.tokens, paper } },
  };
  await page.route(covers, (request) => request.fulfill({ json: { ...deckCover, look } }));
  await mount(<DecksPage />, route);

  const slide = page.getByTestId('deck-row').first().getByTestId('slide-1');
  await expect(slide).toBeAttached();
  expect(await slide.evaluate((el) => el.style.getPropertyValue('--sw-paper'))).toBe(paper);
});

test('a deck with no slides says so and reads nothing', async ({ mount, page }) => {
  const view = { ...decksLibrary, decks: [{ ...deck, slideCount: 0 }], sharedWithMe: [] };
  const asked = await stubCovers(page, view);
  await mount(<DecksPage />, route);

  await expect(page.getByTestId('deck-cover')).toHaveText('No slides');
  await expect(page.getByTestId('deck-cover')).toHaveAttribute('data-state', 'empty');
  expect(asked).toEqual([]);
});

test('a picture that is loading looks unlike one that failed', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/decks': { json: { ...decksLibrary, decks: [deck], sharedWithMe: [] } },
  });
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route(covers, async (request) => {
    await held;
    await request.fulfill({ status: 404, json: { error: 'Deck not found' } });
  });
  await mount(<DecksPage />, route);

  const picture = page.getByTestId('deck-cover');
  await expect(picture).toHaveAttribute('data-state', 'loading');
  await expect(picture).toHaveText('Loading preview');
  fail();
  await expect(picture).toHaveAttribute('data-state', 'failed');
  await expect(picture).toHaveText('No preview');
});

test('in a long library only the rows on screen are read and drawn', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const decks = Array.from({ length: 50 }, (_, i) => ({
    ...deck,
    id: `Deck${i}`,
    title: `Deck ${i}`,
  }));
  const asked = await stubCovers(page, { ...decksLibrary, decks, sharedWithMe: [] });
  await mount(<DecksPage />, route);

  const rows = page.getByTestId('deck-row');
  await expect(rows.first().getByTestId('slide-1')).toBeAttached();
  await expect(rows.last().getByTestId('deck-cover')).toHaveAttribute('data-state', 'loading');
  expect(asked.length).toBeLessThan(25);
  expect(asked).not.toContain('Deck49');

  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows.last().getByTestId('slide-1')).toBeAttached();
  // The first row has left the screen: it is no longer drawn, and coming back reads nothing again.
  await expect(rows.first().getByTestId('slide-1')).toHaveCount(0);
  await rows.first().scrollIntoViewIfNeeded();
  await expect(rows.first().getByTestId('slide-1')).toBeAttached();
  expect(asked.filter((id) => id === 'Deck0')).toHaveLength(1);
});

test('a search with no matches says so, counts none and can be cleared', async ({
  mount,
  page,
}) => {
  await stubCovers(page);
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('deck-row')).toHaveCount(2);

  await page.getByTestId('decks-search').fill('zzzz');

  await expect(page.getByTestId('decks-no-match')).toContainText('No decks match “zzzz”');
  await expect(page.getByTestId('decks-count')).toHaveText('0');
  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.getByTestId('shared-with-me')).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear search' }).click();

  await expect(page.getByTestId('deck-row')).toHaveCount(2);
  await expect(page.getByTestId('decks-count')).toHaveText('2');
  await expect(page.getByTestId('decks-search')).toBeFocused();
});

test('a search counts its matches and hides an empty Shared section', async ({ mount, page }) => {
  await stubCovers(page);
  await mount(<DecksPage />, route);

  await page.getByTestId('decks-search').fill('q4');

  await expect(page.getByTestId('decks-count')).toHaveText('1');
  await expect(page.getByTestId('shared-with-me')).toHaveCount(0);
  await expect(page.getByTestId('decks-no-match')).toHaveCount(0);
});

for (const width of [360, 1024, 1280]) {
  test(`the pictures fit at ${width} px`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubCovers(page);
    await mount(<DecksPage />, route);

    await expect(page.getByTestId('deck-row').first().getByTestId('slide-1')).toBeAttached();
    for (const table of await page.locator('table').all()) {
      expect(
        await table.evaluate((el) => el.scrollWidth - el.parentElement!.clientWidth),
      ).toBeLessThanOrEqual(0);
    }
  });
}

test('the library says it is loading', async ({ mount, page }) => {
  await page.route('**/api/decks', () => new Promise<void>(() => {}));
  await mount(<DecksPage />, route);

  await expect(page.getByTestId('decks-loading')).toContainText('Loading decks…');
  await expect(page.getByTestId('decks-empty')).toHaveCount(0);
});

test('the deck page says it is loading', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me } });
  await page.route('**/api/decks/*', () => new Promise<void>(() => {}));
  await mount(<AppRoutes />, { hooksConfig: { route: '/decks/7Kq2xYp9LmQa' } });

  await expect(page.getByTestId('deck-loading')).toHaveText('Loading deck…');
});

test('a shared row shows the owner avatar and the access as a pill', async ({ mount, page }) => {
  const [shared] = decksLibrary.sharedWithMe;
  const ownerAvatar = { ...shared.ownerAvatar, pictureUrl: null };
  await stubCovers(page, { ...decksLibrary, sharedWithMe: [{ ...shared, ownerAvatar }] });
  await mount(<DecksPage />, route);

  const row = page.getByTestId('shared-row');
  await expect(row.getByTestId('shared-owner-avatar')).toHaveText('AC');
  await expect(row.getByTestId('shared-access')).toHaveClass(/\brounded-full\b/);
  await expect(row.getByTestId('shared-access')).toHaveClass(/\bbg-panel-2\b/);
});

test('the profile keeps the MCP address once agents are connected', async ({
  mount,
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await stubApi(page, { '/api/me': { json: me }, '/api/me/profile': { json: profile } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/profile' } });

  const panel = page.getByTestId('profile-agents');
  await expect(panel.getByTestId('profile-agent')).toHaveCount(2);
  await expect(panel.getByTestId('connect-mcp-url')).toHaveText(profile.mcpUrl);
  await panel.getByRole('button', { name: 'Copy' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(profile.mcpUrl);
});

// Tall enough for every row: a row's picture is drawn only while the row is on screen.
test('screenshot: decks library on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 1400 });
  const [shared] = decksLibrary.sharedWithMe;
  const view = {
    ...decksLibrary,
    decks: [
      { ...deck, title: 'Platform reliability and capacity: the plan for the next four quarters' },
      ...decksLibrary.decks.slice(1),
    ],
    sharedWithMe: [{ ...shared, ownerAvatar: { ...shared.ownerAvatar, pictureUrl: null } }],
  };
  await stubCovers(page, view);
  await stubApi(page, { '/api/me': { json: me } });
  await mount(<AppRoutes />, route);

  await expect(page.locator('[data-testid="deck-cover"][data-state="loaded"]')).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('decks-library-phone.png', { fullPage: true });
});
