import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckRow, DecksLibraryView } from '../../../api/types';
import { decksLibrary } from '../../../test-support/fixtures/screens';
import { gate, settle } from '../../../test-support/gate';
import { callProp } from '../../../test-support/slotProbe';
import { DECK, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const PARENT = 'Q4 platform review';

// The library's own parent with `count` decks of the caller's inside it, in place of those it had.
function withInside(count: number, parentTitle = PARENT): DecksLibraryView {
  const view = changedLibrary({ [DECK.review]: { title: parentTitle } });
  const inside = view.decks.find((row) => row.id === DECK.appendix)!;
  const rows: DeckRow[] = Array.from({ length: count }, (_, index) => ({
    ...inside,
    id: `Inside${index}`,
    title: `Session ${index + 1}`,
  }));
  return { ...view, decks: [...view.decks.filter((row) => row.id !== DECK.appendix), ...rows] };
}

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  view: DecksLibraryView = decksLibrary,
) {
  const library = await stubLibrary(page, view);
  const sent: { path: string; body: unknown }[] = [];
  const answer = gate();
  await page.route('**/api/decks/*', async (request) => {
    if (request.request().method() !== 'DELETE') return request.fallback();
    sent.push({
      path: new URL(request.request().url()).pathname,
      body: request.request().postDataJSON(),
    });
    await answer.opened;
    return request.fulfill({ status: 204 });
  });
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-search')).toBeVisible();
  return { library, sent, release: answer.release };
}

const toggleOf = (page: Page, id: string) =>
  page.locator(`tr[data-deck-id="${id}"]`).first().getByTestId('row-menu-toggle');
const deleteItem = (page: Page) => page.getByTestId('row-delete').getByRole('button');
const dialog = (page: Page) => page.getByTestId('deck-delete-dialog');
const confirm = (page: Page) => page.getByTestId('deck-delete-confirm');
const openDialog = async (page: Page) => {
  await toggleOf(page, DECK.review).click();
  await deleteItem(page).click();
};

test('the menu ends with a delete that counts only the decks that go to Trash', async ({
  mount,
  page,
}) => {
  await open(mount, page);

  await toggleOf(page, DECK.review).click();

  await expect(deleteItem(page)).toHaveText('Delete 2 decks');
  await expect(deleteItem(page)).toHaveAccessibleName(
    `Delete 2 decks: "${PARENT}" and the decks inside it`,
  );
  await expect(page.getByTestId('row-menu').getByRole('button').last()).toHaveText(
    'Delete 2 decks',
  );
  await page.keyboard.press('Escape');
  await toggleOf(page, DECK.shipSmaller).click();
  await expect(deleteItem(page)).toHaveText('Delete deck');
  await expect(deleteItem(page)).toHaveAccessibleName('Delete deck "Ship smaller"');
});

test('the library lists what goes and sends it once, then reads again and focuses search', async ({
  mount,
  page,
}) => {
  const { library, sent, release } = await open(mount, page);
  await openDialog(page);
  await expect(dialog(page)).toHaveAccessibleName(`Delete “${PARENT}” and the deck inside it?`);
  await expect(dialog(page)).toContainText(
    '2 decks will move to Trash. They will be removed for everyone, and shared links will stop working. Only the owner can restore them from Trash.',
  );
  await expect(dialog(page)).toContainText(
    '1 deck inside belongs to someone else. It will be taken out, not deleted.',
  );
  await expect(dialog(page).getByRole('listitem')).toHaveText(['Q4 appendix']);
  await expect(confirm(page)).toHaveText('Delete 2 decks');

  try {
    await confirm(page).evaluate((button) => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(confirm(page)).toBeDisabled();
    await expect.poll(() => sent.length).toBe(1);
    expect(library.reads).toBe(1);
  } finally {
    release();
  }

  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => library.reads).toBe(2);
  await expect(page.getByTestId('decks-search')).toBeFocused();
  expect(sent).toEqual([
    { path: `/api/decks/${DECK.review}`, body: { confirmed: true, inside: [DECK.appendix] } },
  ]);
});

test('cancelling returns focus to the row’s ⋯', async ({ mount, page }) => {
  const { sent } = await open(mount, page);
  await openDialog(page);
  await expect(page.getByTestId('deck-delete-cancel')).toBeFocused();

  await page.getByTestId('deck-delete-cancel').click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(toggleOf(page, DECK.review)).toBeFocused();
  expect(sent).toEqual([]);
});

test('with only other people’s decks inside the words are today’s and no ids go', async ({
  mount,
  page,
}) => {
  const { sent, release } = await open(mount, page, withInside(0));
  release();
  await toggleOf(page, DECK.review).click();
  await expect(deleteItem(page)).toHaveText('Delete deck');
  await deleteItem(page).click();

  await expect(dialog(page)).toHaveAccessibleName(`Delete "${PARENT}"?`);
  await expect(dialog(page)).toContainText('This deck will move to Trash.');
  await expect(dialog(page)).toContainText(
    '1 deck inside belongs to someone else. It will be taken out, not deleted.',
  );
  await expect(dialog(page).getByRole('list')).toHaveCount(0);
  await expect(confirm(page)).toHaveText('Delete deck');
  await confirm(page).click();

  await expect(dialog(page)).toHaveCount(0);
  expect(sent.map((each) => each.body)).toEqual([{ confirmed: true }]);
});

test('thirty decks inside scroll while the buttons stay in view on a phone', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const title = 'A quarterly review of the platform '.repeat(4).slice(0, 120);
  await open(mount, page, withInside(30, title));

  await openDialog(page);

  const list = dialog(page).getByRole('list');
  await expect(list.getByRole('listitem')).toHaveCount(30);
  await expect(confirm(page)).toHaveText('Delete 31 decks');
  await expect(confirm(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('deck-delete-cancel')).toBeInViewport({ ratio: 1 });
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await dialog(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('a changed list keeps the dialog open and lists the library’s decks again', async ({
  mount,
  page,
}) => {
  const library = await stubLibrary(page, withInside(1));
  const bodies: unknown[] = [];
  await page.route(`**/api/decks/${DECK.review}`, (request) => {
    bodies.push(request.request().postDataJSON());
    if (bodies.length > 1) return request.fulfill({ status: 204 });
    library.view = withInside(2);
    return request.fulfill({
      status: 409,
      json: {
        error: 'decksInsideChanged',
        message:
          'This deck holds 2 decks, and they go to Trash with it. Look at the list and confirm again.',
      },
    });
  });
  await mount(<DecksPage />, route);
  await openDialog(page);

  await confirm(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText(
    'This deck holds 2 decks, and they go to Trash with it. Look at the list and confirm again.',
  );
  await expect(dialog(page).getByRole('alert')).toBeFocused();
  await expect(dialog(page).getByRole('listitem')).toHaveText(['Session 1', 'Session 2']);
  await confirm(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(bodies).toEqual([
    { confirmed: true, inside: ['Inside0'] },
    { confirmed: true, inside: ['Inside0', 'Inside1'] },
  ]);
});

test('a list that can’t be read again keeps Delete off until Try again brings it', async ({
  mount,
  page,
}) => {
  const library = await stubLibrary(page, withInside(1));
  const bodies: unknown[] = [];
  let down = false;
  await page.route('**/api/decks', (request) =>
    down ? request.abort('connectionrefused') : request.fallback(),
  );
  await page.route(`**/api/decks/${DECK.review}`, (request) => {
    bodies.push(request.request().postDataJSON());
    if (bodies.length > 1) return request.fulfill({ status: 204 });
    down = true;
    library.view = withInside(2);
    return request.fulfill({
      status: 409,
      json: { error: 'decksInsideChanged', message: 'Look at the list and confirm again.' },
    });
  });
  await mount(<DecksPage />, route);
  await openDialog(page);
  const retry = dialog(page).getByRole('button', {
    name: `Try again to read the decks inside "${PARENT}"`,
  });

  await confirm(page).click();

  await expect(dialog(page)).toContainText("Couldn't read the list again.");
  await expect(retry).toBeFocused();
  await expect(confirm(page)).toBeDisabled();
  await expect(dialog(page).getByRole('listitem')).toHaveText(['Session 1']);
  await retry.click();
  await expect(retry).toBeFocused();
  await expect(confirm(page)).toBeDisabled();

  down = false;
  await retry.click();

  await expect(dialog(page).getByRole('listitem')).toHaveText(['Session 1', 'Session 2']);
  await expect(retry).toHaveCount(0);
  await expect(dialog(page).getByRole('alert')).toBeFocused();
  await confirm(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(bodies).toEqual([
    { confirmed: true, inside: ['Inside0'] },
    { confirmed: true, inside: ['Inside0', 'Inside1'] },
  ]);
});

test('a deck gone from the list says so, and Cancel goes to the search box', async ({
  mount,
  page,
}) => {
  const library = await stubLibrary(page, withInside(1));
  await page.route(`**/api/decks/${DECK.review}`, (request) => {
    const view = withInside(0);
    library.view = { ...view, decks: view.decks.filter((row) => row.id !== DECK.review) };
    return request.fulfill({
      status: 409,
      json: { error: 'decksInsideChanged', message: 'Look at the list and confirm again.' },
    });
  });
  await mount(<DecksPage />, route);
  await openDialog(page);

  await confirm(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Deck not found');
  await expect(dialog(page).getByRole('alert')).toBeFocused();
  await expect(confirm(page)).toBeDisabled();
  await page.getByTestId('deck-delete-cancel').click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('decks-search')).toBeFocused();
});

test('a list read while the delete is out doesn’t say the deck is missing', async ({
  mount,
  page,
}) => {
  const { library, sent, release } = await open(mount, page);
  await openDialog(page);
  await confirm(page).click();
  try {
    await expect.poll(() => sent.length).toBe(1);
    library.view = {
      ...decksLibrary,
      decks: decksLibrary.decks.filter((row) => row.id !== DECK.review),
    };
    await callProp(page, { name: 'DeleteHost' }, 'reload');
    await expect.poll(() => library.reads).toBe(2);
    await settle(page);
    await expect(confirm(page)).toHaveText('Deleting…');
    await expect(dialog(page)).not.toContainText('Deck not found');
  } finally {
    release();
  }
  await expect(dialog(page)).toHaveCount(0);
});
