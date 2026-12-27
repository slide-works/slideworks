import { test, expect } from '@playwright/experimental-ct-react';
import type { Page, Route } from 'playwright/test';
import type { DeckMoveResult } from '../../api/types';
import { callProp, propsOf } from '../../test-support/slotProbe';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../test-support/stubLibrary';
import { DecksPage } from '../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const newAccess = { level: 'named' as const, viewerCount: 3, teamCount: 1 };
const moved: DeckMoveResult = {
  parentId: DECK.review,
  previousParentId: null,
  previousFolderId: FOLDER.leadership,
  newAccess,
};
const boardMenu = { name: 'RowMenu', deckId: DECK.board };

type Sent = { method: string; path: string; body: unknown };

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  answer: { status?: number; json?: unknown } | 'network-down' = { json: moved },
) {
  const library = await stubLibrary(page);
  const sent: Sent[] = [];
  await page.route('**/api/decks/*/{parent,folder,pin}', (request) => {
    sent.push({
      method: request.request().method(),
      path: new URL(request.request().url()).pathname,
      body: request.request().postDataJSON(),
    });
    if (answer === 'network-down') return request.abort('connectionrefused');
    return request.fulfill({ status: answer.status ?? 200, json: answer.json ?? {} });
  });
  await mount(<DecksPage />, route);
  await expect(page.locator(`tr[data-deck-id="${DECK.board}"]`)).toBeVisible();
  return { library, sent };
}

const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement).blur());

const movesOf = async (page: Page) =>
  (await propsOf(page, 'RowMenu', DECK.board))[0]!.moves as Record<string, unknown>;

test('a move sends the parent last seen, opens the new family and re-reads', async ({
  mount,
  page,
}) => {
  const { library, sent } = await open(mount, page);
  library.view = changedLibrary({
    [DECK.board]: { parentId: DECK.review, hiddenParentId: null, folderId: null },
  });

  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);

  await expect(
    page.getByRole('button', { name: 'Decks inside Q4 platform review' }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator(`tr[data-deck-id="${DECK.board}"]`)).toBeVisible();
  expect(sent).toEqual([
    {
      method: 'PUT',
      path: `/api/decks/${DECK.board}/parent`,
      body: { parentId: DECK.review, folderId: FOLDER.leadership, fromParentId: 'Hp6nTr2VbK8s' },
    },
  ]);
  expect(await propsOf(page, 'SharedNotice')).toEqual([
    {
      notice: {
        deckId: DECK.board,
        deckTitle: 'Board update',
        parentTitle: 'Q4 platform review',
        newAccess,
      },
      busy: false,
      error: null,
      undo: 'function',
      dismiss: 'function',
    },
  ]);
});

test('Undo sends the deck back and clears the notice', async ({ mount, page }) => {
  const { sent } = await open(mount, page);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);

  await callProp(page, { name: 'SharedNotice' }, 'undo');

  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(0);
  expect(sent.at(-1)!.body).toEqual({
    parentId: null,
    folderId: FOLDER.leadership,
    fromParentId: DECK.review,
  });
  await expect(
    page.locator(`tr[data-deck-id="${DECK.board}"]`).getByTestId('row-menu-toggle'),
  ).toBeFocused();
});

test('Undo is still sent when the folders can’t be read first', async ({ mount, page }) => {
  const { sent } = await open(mount, page);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);
  let failed = 0;
  await page.route('**/api/decks', (request) => {
    failed += 1;
    return request.abort('connectionrefused');
  });

  await callProp(page, { name: 'SharedNotice' }, 'undo');

  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(0);
  expect(failed).toBeGreaterThan(0);
  expect(sent.map((each) => each.body)).toHaveLength(2);
  expect(sent.at(-1)!.body).toEqual({
    parentId: null,
    folderId: FOLDER.leadership,
    fromParentId: DECK.review,
  });
});

const noticeError = async (page: Page) => (await propsOf(page, 'SharedNotice'))[0]?.error;

test('an Undo that fails keeps the notice, and its error goes to the notice alone', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);
  await page.route('**/api/decks/*/parent', (request) =>
    request.fulfill({ status: 404, json: { error: 'Folder not found' } }),
  );

  await callProp(page, { name: 'SharedNotice' }, 'undo');

  await expect.poll(() => noticeError(page)).toBe('Folder not found');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('another change that fails while the notice shows says so in the page, not beside Undo', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);
  await page.route('**/api/decks/*/pin', (request) =>
    request.fulfill({ status: 404, json: { error: 'Deck not found' } }),
  );

  await callProp(page, boardMenu, 'moves.setPinned', '$deck', true);

  await expect(page.getByRole('alert')).toHaveText('Deck not found');
  expect(await noticeError(page)).toBeNull();
});

test('Dismiss clears the notice, and the next move does too', async ({ mount, page }) => {
  await open(mount, page);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);
  await callProp(page, { name: 'SharedNotice' }, 'dismiss');
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(0);

  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(1);
  await callProp(page, boardMenu, 'moves.moveToFolder', '$deck', null);
  await expect.poll(async () => (await propsOf(page, 'SharedNotice')).length).toBe(0);
});

test('taking out, filing and pinning call their routes', async ({ mount, page }) => {
  const { library, sent } = await open(mount, page);
  const reads = library.reads;
  // The list is read again and the controls are back: the next change is taken.
  const done = async (count: number) => {
    await expect.poll(() => library.reads).toBe(reads + count);
    await expect.poll(async () => (await movesOf(page)).busy).toBe(false);
  };

  await callProp(page, boardMenu, 'moves.takeOut', '$deck', FOLDER.leadership);
  await done(1);
  await callProp(page, boardMenu, 'moves.moveToFolder', '$deck', null);
  await done(2);
  await callProp(page, boardMenu, 'moves.setPinned', '$deck', true);
  await done(3);

  expect(sent).toEqual([
    {
      method: 'PUT',
      path: `/api/decks/${DECK.board}/parent`,
      body: { parentId: null, folderId: FOLDER.leadership, fromParentId: 'Hp6nTr2VbK8s' },
    },
    { method: 'PUT', path: `/api/decks/${DECK.board}/folder`, body: { folderId: null } },
    { method: 'PUT', path: `/api/decks/${DECK.board}/pin`, body: { pinned: true } },
  ]);
});

test('a failed move shows the server’s words and puts the list back', async ({ mount, page }) => {
  const { library } = await open(mount, page, {
    status: 409,
    json: { error: 'This deck was moved since you last looked. Try again.' },
  });
  library.view = changedLibrary({ [DECK.board]: { title: 'Board update, moved elsewhere' } });
  const reads = library.reads;

  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);

  await expect(page.getByRole('alert')).toHaveText(
    'This deck was moved since you last looked. Try again.',
  );
  await expect(page.getByTestId('deck-title').filter({ hasText: 'moved elsewhere' })).toBeVisible();
  expect(library.reads).toBe(reads + 1);
  await expect.poll(async () => (await movesOf(page)).busy).toBe(false);
});

test('a move that cannot reach the server says so', async ({ mount, page }) => {
  await open(mount, page, 'network-down');

  await callProp(page, boardMenu, 'moves.moveToFolder', '$deck', null);

  await expect(page.getByRole('alert')).toHaveText("Can't reach SlideWorks.");
});

test('a second move while the first is out does nothing', async ({ mount, page }) => {
  const { library } = await open(mount, page);
  const held: Route[] = [];
  await page.route('**/api/decks/*/{parent,folder,pin}', (request) => void held.push(request));
  const reads = library.reads;

  await callProp(page, boardMenu, 'moves.moveToFolder', '$deck', null);
  await expect.poll(async () => (await movesOf(page)).busy).toBe(true);
  await callProp(page, boardMenu, 'moves.setPinned', '$deck', true);
  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);
  await held[0]!.fulfill({ status: 204 });

  await expect.poll(async () => (await movesOf(page)).busy).toBe(false);
  expect(library.reads).toBe(reads + 1);
  expect(held).toHaveLength(1);
});

test('focusRow waits for the re-read, and prefers the row outside Pinned', async ({
  mount,
  page,
}) => {
  const { library } = await open(mount, page);
  library.view = changedLibrary({ [DECK.board]: { pinned: true } });
  await callProp(page, { name: 'FolderRail' }, 'reload');
  await expect(page.locator(`tr[data-deck-id="${DECK.board}"]`)).toHaveCount(1);
  const held: Route[] = [];
  await page.route('**/api/decks/*/pin', (request) => void held.push(request));
  library.view = changedLibrary({ [DECK.board]: { pinned: false } });

  const pinButton = { name: 'PinButton', deckId: DECK.board };
  await callProp(page, pinButton, 'moves.setPinned', '$deck', false);
  await callProp(page, pinButton, 'focusRow', DECK.board, 'menu');
  await expect.poll(() => held.length).toBe(1);
  await expect(page.locator('[data-testid="row-menu-toggle"]:focus')).toHaveCount(0);
  await held[0]!.fulfill({ status: 204 });

  await expect(
    page.locator(
      `[data-section="rest"] tr[data-deck-id="${DECK.board}"] [data-testid="row-menu-toggle"]`,
    ),
  ).toBeFocused();
});

test('focusRow takes the row outside Pinned, then Pinned, then the search box', async ({
  mount,
  page,
}) => {
  await stubLibrary(page, changedLibrary({ [DECK.appendix]: { pinned: true } }));
  await mount(<DecksPage />, route);
  await expect(page.locator(`tr[data-deck-id="${DECK.board}"]`)).toBeVisible();
  const pinButton = { name: 'PinButton', deckId: DECK.board };
  const toggleIn = (section: string, id: string) =>
    page.locator(
      `[data-section="${section}"] tr[data-deck-id="${id}"] [data-testid="row-menu-toggle"]`,
    );

  // The family is closed, so the pinned copy is the only one.
  await callProp(page, pinButton, 'focusRow', DECK.appendix, 'menu');
  await expect(toggleIn('pinned', DECK.appendix)).toBeFocused();
  await page.getByRole('button', { name: 'Decks inside Q4 platform review' }).click();
  await blur(page);
  await callProp(page, pinButton, 'focusRow', DECK.appendix, 'menu');
  await expect(toggleIn('rest', DECK.appendix)).toBeFocused();
  await blur(page);
  await callProp(page, pinButton, 'focusRow', 'Nowhere00000', 'menu');
  await expect(page.getByTestId('decks-search')).toBeFocused();

  // Until the pin button draws itself, one stands in for it.
  const row = page.locator(`tr[data-deck-id="${DECK.board}"]`);
  await row.evaluate((element) => {
    const button = document.createElement('button');
    button.dataset.testid = 'pin-toggle';
    element.lastElementChild!.append(button);
  });
  await blur(page);
  await callProp(page, pinButton, 'focusRow', DECK.board, 'pin');
  await expect(row.getByTestId('pin-toggle').first()).toBeFocused();
});

test('focusRow leaves someone who has moved on where they are', async ({ mount, page }) => {
  await open(mount, page);
  const held: Route[] = [];
  await page.route('**/api/decks/*/pin', (request) => void held.push(request));
  const pinButton = { name: 'PinButton', deckId: DECK.board };

  await callProp(page, pinButton, 'moves.setPinned', '$deck', true);
  await callProp(page, pinButton, 'focusRow', DECK.board, 'menu');
  await expect.poll(() => held.length).toBe(1);
  await page.getByTestId('decks-search').fill('board');
  await held[0]!.fulfill({ status: 204 });
  await expect.poll(async () => (await movesOf(page)).busy).toBe(false);

  await expect(page.getByTestId('decks-search')).toBeFocused();
  // Asked after they have moved on: a section that closes late must not pull them back either.
  await callProp(page, pinButton, 'focusRow', DECK.board, 'menu');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
  await expect(page.getByTestId('decks-search')).toBeFocused();
});

test('a family closed during a search opens again when a deck is put inside it', async ({
  mount,
  page,
}) => {
  await open(mount, page);
  await page.getByTestId('decks-search').fill('a');
  const toggle = page.getByRole('button', { name: 'Decks inside Q4 platform review' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await callProp(page, boardMenu, 'moves.putInside', '$deck', DECK.review);

  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});
