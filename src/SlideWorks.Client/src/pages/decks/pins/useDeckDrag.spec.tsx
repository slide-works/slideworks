import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { DecksLibraryView } from '../../../api/types';
import { DeckDragHarness } from '../../../test-support/DeckDragHarness';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

// The grouped library with the pinned shared deck open for editing, so that it takes decks.
const editable = changedLibrary({ [DECK.checklist]: { access: 'write' } });

type Mount = (component: React.ReactElement) => Promise<unknown>;
type Harness = Locator & { update(component: React.ReactElement): Promise<void> };

async function open(mount: Mount, library: DecksLibraryView = editable, busy = false) {
  const moves: string[] = [];
  const onMove = (move: string) => void moves.push(move);
  const harness = (await mount(
    <DeckDragHarness library={library} busy={busy} onMove={onMove} />,
  )) as Harness;
  const update = (next: DecksLibraryView) =>
    harness.update(<DeckDragHarness library={next} onMove={onMove} />);
  return { moves, update };
}

const row = (page: Page, id: string) => page.locator(`tr[data-deck-id="${id}"]`).last();
const folder = (page: Page, id: string) => page.locator(`[data-folder-drop="${id}"]`);
const marked = (page: Page) => page.locator('[data-drop-over]');

// The mouse holds the deck over the target, and stays down.
async function holdOver(page: Page, source: Locator, target: Locator) {
  await source.hover();
  await page.mouse.down();
  await over(target);
}

// Twice: the first move of a drag is only sure to say it entered, and the second that it is over.
async function over(target: Locator) {
  await target.hover();
  await target.hover();
}

async function drag(page: Page, source: Locator, target: Locator) {
  await holdOver(page, source, target);
  await page.mouse.up();
}

// An allowed drop made after the refused ones: the collector then holds it and nothing else, so it was listening.
async function onlyTheControlMoves(page: Page, moves: string[]) {
  await drag(page, row(page, DECK.shipSmaller), folder(page, FOLDER.onboarding));
  await expect.poll(() => moves).toEqual([`moveToFolder ${DECK.shipSmaller} ${FOLDER.onboarding}`]);
}

test('a drop on a folder files the deck, and No folder takes it too', async ({ mount, page }) => {
  const { moves } = await open(mount);

  await drag(page, row(page, DECK.shipSmaller), folder(page, FOLDER.leadership));
  await drag(page, row(page, DECK.review), folder(page, 'none'));

  await expect
    .poll(() => moves)
    .toEqual([
      `moveToFolder ${DECK.shipSmaller} ${FOLDER.leadership}`,
      `moveToFolder ${DECK.review} null`,
    ]);
  await expect(marked(page)).toHaveCount(0);
});

test('a drop of an inside deck on a folder takes it out into it', async ({ mount, page }) => {
  const { moves } = await open(mount);

  await drag(page, row(page, DECK.appendix), folder(page, FOLDER.onboarding));
  await drag(page, row(page, DECK.appendix), folder(page, 'none'));

  await expect
    .poll(() => moves)
    .toEqual([`takeOut ${DECK.appendix} ${FOLDER.onboarding}`, `takeOut ${DECK.appendix} null`]);
});

test('a drop on a folder only files a deck whose parent is hidden', async ({ mount, page }) => {
  const { moves } = await open(mount);

  await drag(page, row(page, DECK.board), folder(page, FOLDER.onboarding));

  await expect.poll(() => moves).toEqual([`moveToFolder ${DECK.board} ${FOLDER.onboarding}`]);
});

test('a drop on a deck puts it inside, a shared one that takes decks included', async ({
  mount,
  page,
}) => {
  const { moves } = await open(mount);

  await drag(page, row(page, DECK.shipSmaller), row(page, DECK.review));
  await drag(page, row(page, DECK.board), row(page, DECK.checklist));

  await expect
    .poll(() => moves)
    .toEqual([
      `putInside ${DECK.shipSmaller} ${DECK.review}`,
      `putInside ${DECK.board} ${DECK.checklist}`,
    ]);
});

test('the target under the drag is outlined, and only that one', async ({ mount, page }) => {
  await open(mount);

  await holdOver(page, row(page, DECK.shipSmaller), row(page, DECK.review));
  await expect(marked(page)).toHaveCount(1);
  await expect(row(page, DECK.review)).toHaveAttribute('data-drop-over', 'true');
  await expect(row(page, DECK.review)).toHaveCSS('outline-style', 'dashed');

  await over(folder(page, FOLDER.leadership));
  await expect(marked(page)).toHaveCount(1);
  await expect(folder(page, FOLDER.leadership)).toHaveCSS('outline-style', 'dashed');
  await expect(row(page, DECK.review)).toHaveCSS('outline-style', 'none');
  await page.mouse.up();
});

const REFUSED: [string, string, (page: Page) => Locator][] = [
  ['itself', DECK.shipSmaller, (page) => row(page, DECK.shipSmaller)],
  ['a deck inside another', DECK.shipSmaller, (page) => row(page, DECK.appendix)],
  ['a view-only shared row', DECK.shipSmaller, (page) => row(page, DECK.onboarding)],
  ['a deck under a hidden parent', DECK.shipSmaller, (page) => row(page, DECK.board)],
  ['a deck, when it holds decks', DECK.review, (page) => row(page, DECK.checklist)],
  ['the deck it is already in', DECK.appendix, (page) => row(page, DECK.review)],
  ['All decks', DECK.shipSmaller, (page) => page.getByRole('button', { name: 'All decks' })],
  ['the folder it is already in', DECK.review, (page) => folder(page, FOLDER.leadership)],
  ['No folder, when it is in none', DECK.shipSmaller, (page) => folder(page, 'none')],
];
for (const [name, deck, target] of REFUSED) {
  test(`a drop on ${name} does nothing and shows no target`, async ({ mount, page }) => {
    const { moves } = await open(mount);

    await holdOver(page, row(page, deck), target(page));
    await expect(marked(page)).toHaveCount(0);
    await page.mouse.up();

    await onlyTheControlMoves(page, moves);
  });
}

test('a shared row cannot be dragged', async ({ mount, page }) => {
  const { moves } = await open(mount);

  await holdOver(page, row(page, DECK.checklist), folder(page, FOLDER.leadership));
  await expect(marked(page)).toHaveCount(0);
  await page.mouse.up();

  await onlyTheControlMoves(page, moves);
});

test('nothing is a target while a change is out', async ({ mount, page }) => {
  const { moves, update } = await open(mount, editable, true);

  await holdOver(page, row(page, DECK.shipSmaller), folder(page, FOLDER.leadership));
  await expect(marked(page)).toHaveCount(0);
  await page.mouse.up();
  await update(editable);

  await onlyTheControlMoves(page, moves);
});

test('a drag that ends outside the page leaves no target marked', async ({ mount, page }) => {
  const { moves } = await open(mount);

  await holdOver(page, row(page, DECK.shipSmaller), row(page, DECK.review));
  await expect(marked(page)).toHaveCount(1);
  await page.getByText('Outside the page').hover();
  await expect(marked(page)).toHaveCount(0);
  await page.mouse.up();

  expect(moves).toEqual([]);
});

test('a drag that leaves the window leaves no target marked', async ({ mount, page }) => {
  await open(mount);
  await holdOver(page, row(page, DECK.shipSmaller), row(page, DECK.review));
  await expect(marked(page)).toHaveCount(1);

  // The window's edge: the browser says the drag left for nowhere.
  await row(page, DECK.review).dispatchEvent('dragleave', { relatedTarget: null });

  await expect(marked(page)).toHaveCount(0);
  await page.mouse.up();
});

test('a re-read in the middle of a drag is what the drop goes by', async ({ mount, page }) => {
  const { moves, update } = await open(mount);
  await holdOver(page, row(page, DECK.shipSmaller), row(page, DECK.checklist));
  await expect(marked(page)).toHaveCount(1);

  // The dragged deck turns out to hold a deck now.
  await update(changedLibrary({ [DECK.appendix]: { parentId: DECK.shipSmaller } }, editable));
  await over(row(page, DECK.checklist));
  await expect(marked(page)).toHaveCount(0);
  await over(folder(page, FOLDER.leadership));
  await page.mouse.up();

  await expect.poll(() => moves).toEqual([`moveToFolder ${DECK.shipSmaller} ${FOLDER.leadership}`]);
});

test('a re-read that takes the dragged row away leaves nothing marked', async ({ mount, page }) => {
  const { moves, update } = await open(mount);
  await holdOver(page, row(page, DECK.shipSmaller), row(page, DECK.review));
  await expect(marked(page)).toHaveCount(1);

  await update({
    ...editable,
    decks: editable.decks.filter((deck) => deck.id !== DECK.shipSmaller),
  });
  await over(folder(page, FOLDER.leadership));
  await page.mouse.up();

  await expect(marked(page)).toHaveCount(0);
  expect(moves).toEqual([]);
});

const FOREIGN: [string, string, string][] = [
  ['file', 'Files', ''],
  ['piece of text', 'text/plain', 'Ship smaller'],
  ['link', 'text/uri-list', 'https://example.com/'],
  // The same data type and a real deck's id, from a drag that didn't begin in this page: another tab's.
  ['deck of another page’s', 'application/x-slideworks-deck', DECK.shipSmaller],
];
for (const [name, type, data] of FOREIGN) {
  test(`a dragged ${name} does nothing and shows no target`, async ({ mount, page }) => {
    const { moves } = await open(mount);
    // A deck was dragged before, so there is an id the page could wrongly go by.
    await drag(page, row(page, DECK.shipSmaller), page.getByText('Outside the page'));
    const transfer = await page.evaluateHandle(
      ([type, data]) => {
        const made = new DataTransfer();
        if (type === 'Files') made.items.add(new File(['x'], 'talk.md'));
        else made.setData(type, data);
        return made;
      },
      [type, data] as const,
    );

    for (const target of [row(page, DECK.review), folder(page, FOLDER.leadership)]) {
      // False from dispatchEvent is preventDefault: the page taking the drop.
      const refused = await target.evaluate(
        (element, dataTransfer) =>
          ['dragover', 'drop'].map((kind) =>
            element.dispatchEvent(
              new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer }),
            ),
          ),
        transfer,
      );
      expect(refused).toEqual([true, true]);
      await expect(marked(page)).toHaveCount(0);
    }

    await onlyTheControlMoves(page, moves);
  });
}

test('a pinned deck’s two rows drag the same deck', async ({ mount, page }) => {
  const { moves } = await open(mount);
  const rows = page.locator(`tr[data-deck-id="${DECK.shipSmaller}"]`);
  await expect(rows).toHaveCount(2);

  await drag(page, rows.first(), folder(page, FOLDER.leadership));
  await drag(page, rows.last(), folder(page, FOLDER.leadership));

  await expect
    .poll(() => moves)
    .toEqual(Array(2).fill(`moveToFolder ${DECK.shipSmaller} ${FOLDER.leadership}`));
});

test('on the page, a row dragged by its title files the deck in the rail’s folder', async ({
  mount,
  page,
}) => {
  await stubLibrary(page);
  const sent: unknown[] = [];
  await page.route('**/api/decks/*/folder', (request) => {
    sent.push(request.request().postDataJSON());
    return request.fulfill({ status: 204 });
  });
  await (mount as (component: React.ReactElement, options: object) => Promise<unknown>)(
    <DecksPage />,
    { hooksConfig: { route: '/decks' } },
  );
  const title = row(page, DECK.shipSmaller).getByTestId('deck-title');

  await drag(page, title, folder(page, FOLDER.leadership));

  await expect.poll(() => sent).toEqual([{ folderId: FOLDER.leadership }]);
});
