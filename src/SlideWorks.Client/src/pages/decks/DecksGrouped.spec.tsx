import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView, DeckTrashView } from '../../api/types';
import { deckCover, decksLibrary } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../test-support/stubLibrary';
import { DeckTrashPage } from '../DeckTrashPage';
import { DecksPage } from '../DecksPage';

// The grouped library's states, pictured at a laptop's and a phone's width. The library itself, a family open, is
// pictured in DecksGrouping.spec.tsx.
const at = (route: string) => ({ hooksConfig: { route } });
const rowOf = (page: Page, id: string) => page.locator(`tr[data-deck-id="${id}"]`);
const openMenu = (page: Page, id: string) => rowOf(page, id).getByTestId('row-menu-toggle').click();

async function stubCoveredLibrary(page: Page, view: DecksLibraryView = decksLibrary) {
  const library = await stubLibrary(page, view);
  await stubApi(page, { '/api/decks/*/cover': { json: deckCover } });
  return library;
}

// Every picture on screen has been drawn, and the fonts are in.
async function settled(page: Page) {
  await expect(page.locator('[data-testid="deck-cover"]').first()).toHaveAttribute(
    'data-state',
    'loaded',
  );
  await expect(page.locator('[data-testid="deck-cover"][data-state="loading"]')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
}

const trash: DeckTrashView = {
  decks: [
    {
      id: 'Trashed00001',
      title: 'Q4 platform review',
      deletedLabel: 'Deleted 2 min ago',
      decksInside: ['Q4 appendix: backup numbers', 'Q4 risks'],
    },
    {
      id: 'Trashed00002',
      title: 'Team planning',
      deletedLabel: 'Deleted yesterday',
      decksInside: [],
    },
  ],
};

test('the grouped library with long titles and folder names is no wider than a phone', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 1800 });
  // 120 and 60 characters, the second with no space to break at.
  const title = 'Platform reliability and capacity: the plan for the next four quarters '
    .repeat(2)
    .slice(0, 120);
  const folderName = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone1234';
  const long = <T extends { title: string }>(row: T): T => ({ ...row, title });
  await stubCoveredLibrary(page, {
    ...decksLibrary,
    folders: decksLibrary.folders.map((folder) => ({ ...folder, name: folderName })),
    decks: decksLibrary.decks.map(long),
    sharedWithMe: decksLibrary.sharedWithMe.map(long),
  });
  await mount(<DecksPage />, at('/decks'));
  await rowOf(page, DECK.review).getByTestId('family-toggle').click();
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
  await expect(page.getByTestId('folder-rail')).toContainText(folderName);
  await settled(page);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(360);

  // The ⋯ popover, which names the decks and folders too.
  await openMenu(page, DECK.shipSmaller);
  await expect(page.getByTestId('row-menu')).toBeVisible();
  const box = (await page.getByTestId('row-menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await width()).toBeLessThanOrEqual(360);
});

for (const [name, width, height, tall] of [
  ['laptop', 1280, 760, 760],
  ['phone', 360, 740, 1400],
] as const) {
  test(`screenshot: an open folder, on a ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: tall });
    await stubCoveredLibrary(page, changedLibrary({ [DECK.board]: { pinned: true } }));
    await mount(<DecksPage />, at(`/decks?folder=${FOLDER.leadership}`));
    await rowOf(page, DECK.review).getByTestId('family-toggle').click();
    await expect(rowOf(page, DECK.appendix)).toBeVisible();
    await settled(page);
    await expect(page).toHaveScreenshot(`decks-folder-open-${name}.png`, { fullPage: true });
  });

  test(`screenshot: the Undo notice, on a ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    const before = changedLibrary({ [DECK.shipSmaller]: { pinned: false } });
    const library = await stubCoveredLibrary(page, before);
    await page.route('**/api/decks/*/parent', (route) => {
      library.view = changedLibrary({ [DECK.shipSmaller]: { parentId: DECK.review } }, before);
      return route.fulfill({
        json: {
          parentId: DECK.review,
          previousParentId: null,
          previousFolderId: null,
          newAccess: { level: 'named', viewerCount: 3, teamCount: 1 },
        },
      });
    });
    await mount(<DecksPage />, at('/decks'));
    await openMenu(page, DECK.shipSmaller);
    const inside = page.getByTestId('row-inside');
    await inside.getByRole('combobox').selectOption(DECK.review);
    await inside.getByRole('button', { name: /^Move/ }).click();
    await expect(page.getByTestId('shared-notice')).toBeVisible();
    await expect(rowOf(page, DECK.shipSmaller)).toBeVisible();
    await expect(page.getByTestId('row-menu')).toHaveCount(0);
    await settled(page);
    await expect(page).toHaveScreenshot(`decks-undo-notice-${name}.png`);
  });

  test(`screenshot: the delete dialog for a parent, on a ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    await stubCoveredLibrary(page);
    await mount(<DecksPage />, at('/decks'));
    await openMenu(page, DECK.review);
    await page.getByTestId('row-delete').getByRole('button').click();
    await expect(page.getByTestId('deck-delete-dialog')).toBeVisible();
    await settled(page);
    await expect(page).toHaveScreenshot(`decks-delete-family-${name}.png`);
  });

  test(`screenshot: Trash with a family in it, on a ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    await stubApi(page, { '/api/decks/trash': { json: trash } });
    await mount(<DeckTrashPage />, at('/decks/trash'));
    await expect(page.getByTestId('deleted-deck-row')).toHaveCount(2);
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`decks-trash-family-${name}.png`);
  });
}
