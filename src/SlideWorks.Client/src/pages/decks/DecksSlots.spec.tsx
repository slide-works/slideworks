import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../../api/types';
import { decksLibrary } from '../../test-support/fixtures/screens';
import { callProp, propsOf, recordHook } from '../../test-support/slotProbe';
import { DECK, FOLDER, stubLibrary } from '../../test-support/stubLibrary';
import { DecksPage } from '../DecksPage';

// What the page hands each slot (contract C9). Later tasks fill the slots and can't change the page.
const route = { hooksConfig: { route: '/decks' } };
const moves = {
  putInside: 'function',
  takeOut: 'function',
  moveToFolder: 'function',
  setPinned: 'function',
  undo: 'function',
  dismiss: 'function',
  busy: false,
  notice: null,
  error: null,
};
const own = (id: string) => ({ ...decksLibrary.decks.find((row) => row.id === id)!, own: true });
const shared = (id: string) => ({
  ...decksLibrary.sharedWithMe.find((row) => row.id === id)!,
  own: false,
});

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  view: DecksLibraryView = decksLibrary,
) {
  await stubLibrary(page, view);
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-search')).toBeVisible();
  await expect(page.getByTestId('decks-loading')).toHaveCount(0);
}

const openMenu = (page: Page, id: string) =>
  page.locator(`tr[data-deck-id="${id}"]`).getByTestId('row-menu-toggle').click();

test('FolderRail gets the library, the place, searching, onPlace and reload', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  const rail = {
    library: decksLibrary,
    place: 'all',
    searching: false,
    onPlace: 'function',
    reload: 'function',
  };
  expect(await propsOf(page, 'FolderRail')).toEqual([rail]);

  await page.getByTestId('decks-search').fill('  ');
  expect(await propsOf(page, 'FolderRail')).toEqual([rail]);
  await page.getByTestId('decks-search').fill('q4');
  await expect.poll(() => propsOf(page, 'FolderRail')).toEqual([{ ...rail, searching: true }]);
  await callProp(page, { name: 'FolderRail' }, 'onPlace', FOLDER.leadership);
  await expect
    .poll(() => propsOf(page, 'FolderRail'))
    .toEqual([{ ...rail, place: FOLDER.leadership }]);
});

const FEW: [string, Partial<DecksLibraryView>, number][] = [
  ['no deck and no folder', { decks: [], sharedWithMe: [], folders: [] }, 0],
  ['only a folder', { decks: [], sharedWithMe: [] }, 1],
  ['only a shared deck', { decks: [], folders: [] }, 1],
];
for (const [name, view, drawn] of FEW) {
  test(`FolderRail with ${name} is drawn ${drawn} times`, async ({ mount, page }) => {
    await open(mount, page, { ...decksLibrary, ...view });
    expect(await propsOf(page, 'FolderRail')).toHaveLength(drawn);
  });
}

test('an own row’s popover mounts FolderSection, InsideSection and DeleteSection', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await openMenu(page, DECK.review);
  const deck = own(DECK.review);

  expect(await propsOf(page, 'FolderSection')).toEqual([
    { deck, library: decksLibrary, moves, close: 'function', reload: 'function' },
  ]);
  expect(await propsOf(page, 'InsideSection')).toEqual([
    { deck, library: decksLibrary, moves, close: 'function' },
  ]);
  expect(await propsOf(page, 'DeleteSection')).toEqual([
    { deck, library: decksLibrary, close: 'function', onDelete: 'function' },
  ]);
});

test('a shared row’s popover has InsideSection only when it can be taken out', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await openMenu(page, DECK.onboarding);
  expect(await propsOf(page, 'FolderSection')).toEqual([
    {
      deck: shared(DECK.onboarding),
      library: decksLibrary,
      moves,
      close: 'function',
      reload: 'function',
    },
  ]);
  expect(await propsOf(page, 'InsideSection')).toEqual([]);
  expect(await propsOf(page, 'DeleteSection')).toEqual([]);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Decks inside Q4 platform review' }).click();
  await openMenu(page, DECK.stories);
  expect(await propsOf(page, 'InsideSection')).toEqual([
    { deck: shared(DECK.stories), library: decksLibrary, moves, close: 'function' },
  ]);
  expect(await propsOf(page, 'DeleteSection')).toEqual([]);
});

test('close shuts the popover and returns focus to the row’s ⋯', async ({ mount, page }) => {
  await open(mount, page);
  await openMenu(page, DECK.review);
  await callProp(page, { name: 'FolderSection' }, 'close');

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(
    page.locator(`tr[data-deck-id="${DECK.review}"]`).getByTestId('row-menu-toggle'),
  ).toBeFocused();
});

test('onDelete mounts DeleteHost outside the popover, until Cancel', async ({ mount, page }) => {
  await open(mount, page);
  expect(await propsOf(page, 'DeleteHost')).toEqual([]);
  await openMenu(page, DECK.review);

  await callProp(page, { name: 'DeleteSection' }, 'onDelete');

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  expect(await propsOf(page, 'DeleteHost')).toEqual([
    {
      deck: own(DECK.review),
      library: decksLibrary,
      reload: 'function',
      onCancel: 'function',
      onDeleted: 'function',
    },
  ]);
  await callProp(page, { name: 'DeleteHost' }, 'onCancel');
  await expect.poll(() => propsOf(page, 'DeleteHost')).toEqual([]);
  await expect(
    page.locator(`tr[data-deck-id="${DECK.review}"]`).getByTestId('row-menu-toggle'),
  ).toBeFocused();
});

test('onDeleted closes DeleteHost, re-reads and focuses the search box', async ({
  mount,
  page,
}) => {
  const library = await stubLibrary(page);
  await mount(<DecksPage />, route);
  await openMenu(page, DECK.review);
  await callProp(page, { name: 'DeleteSection' }, 'onDelete');
  await expect.poll(async () => (await propsOf(page, 'DeleteHost')).length).toBe(1);
  const reads = library.reads;

  // The host is a modal: it is confirmed, so that it has closed itself when the page moves the focus.
  await page.route(`**/api/decks/${DECK.review}`, (request) => request.fulfill({ status: 204 }));
  await page.getByTestId('deck-delete-confirm').click();

  await expect.poll(() => propsOf(page, 'DeleteHost')).toEqual([]);
  await expect(page.getByTestId('decks-search')).toBeFocused();
  await expect.poll(() => library.reads).toBe(reads + 1);
});

test('every row has a PinButton, own and shared', async ({ mount, page }) => {
  await open(mount, page);
  const buttons = await propsOf(page, 'PinButton');
  expect(buttons).toHaveLength(5);
  expect(await propsOf(page, 'PinButton', DECK.checklist)).toEqual([
    { deck: shared(DECK.checklist), moves, focusRow: 'function' },
  ]);
  expect(await propsOf(page, 'PinButton', DECK.board)).toEqual([
    { deck: own(DECK.board), moves, focusRow: 'function' },
  ]);
});

test('the notice goes under the deck’s row, at the end without one, and at the bottom of a phone', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await page.route('**/api/decks/*/parent', (request) =>
    request.fulfill({
      json: {
        parentId: DECK.review,
        previousParentId: null,
        previousFolderId: null,
        newAccess: { level: 'named', viewerCount: 3, teamCount: 1 },
      },
    }),
  );
  await openMenu(page, DECK.board);
  await callProp(page, { name: 'InsideSection' }, 'moves.putInside', '$deck', DECK.review);
  const place = page.getByTestId('notice-place');
  await expect(place).toHaveCount(1);
  // Under the row, in the table.
  await expect(
    page.locator(`tr[data-deck-id="${DECK.board}"] + tr [data-testid="notice-place"]`),
  ).toHaveCount(1);

  await page.setViewportSize({ width: 360, height: 640 });
  await expect(place).toHaveCSS('position', 'fixed');
  await expect(place).toHaveCSS('bottom', '8px');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(place).toHaveCSS('position', 'static');

  await page.getByTestId('decks-search').fill('onboarding');
  await expect(page.locator(`tr[data-deck-id="${DECK.board}"]`)).toHaveCount(0);
  await expect(place).toHaveCount(1);
  await expect(page.locator('table [data-testid="notice-place"]')).toHaveCount(0);
  expect(await propsOf(page, 'SharedNotice')).toHaveLength(1);
});

test('useDeckDrag gets the page’s root, the library and the moves', async ({ mount, page }) => {
  await recordHook(page, 'useDeckDrag');
  await open(mount, page);

  const given = await page.evaluate(() => {
    const [root, library, moves] = (window as unknown as { hookArgs: unknown[] }).hookArgs as [
      { current: HTMLElement },
      unknown,
      Record<string, unknown>,
    ];
    return {
      root: root.current.dataset.testid,
      library,
      moves: JSON.parse(
        JSON.stringify(moves, (_, value) => (typeof value === 'function' ? 'function' : value)),
      ) as unknown,
    };
  });

  expect(given).toEqual({ root: 'decks-page', library: decksLibrary, moves });
});
