import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../../../api/types';
import { decksLibrary } from '../../../test-support/fixtures/screens';
import { gate, settle } from '../../../test-support/gate';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const NEW_ID = 'fld_NewFolder001';
const OWNER_LINE = 'Your folders are your own, so the owner doesn’t see this.';

const toggleOf = (page: Page, id: string) =>
  page.locator(`tr[data-deck-id="${id}"]`).getByTestId('row-menu-toggle');
const section = (page: Page) => page.getByTestId('row-folder');
const selectOf = (page: Page) => section(page).getByRole('combobox');
const fieldOf = (page: Page) => section(page).getByTestId('folder-name');
const moveButton = (page: Page) => section(page).getByRole('button', { name: /^Move / });
// Chooses in the select, then presses Move.
const moveTo = async (page: Page, value: string) => {
  await selectOf(page).selectOption(value);
  await moveButton(page).click();
};

type Sent = { method: string; path: string; body: unknown };

// The routes that make a folder and file a deck, keeping the library the way the server would.
async function stubFiling(page: Page, view: DecksLibraryView = decksLibrary) {
  const library = await stubLibrary(page, view);
  const server = {
    library,
    sent: [] as Sent[],
    refuseFolder: null as string | null,
    refuseFiling: null as string | null,
    hold: Promise.resolve(),
  };
  const record = (request: { method(): string; url(): string; postDataJSON(): unknown }) =>
    server.sent.push({
      method: request.method(),
      path: new URL(request.url()).pathname,
      body: request.postDataJSON(),
    });
  await page.route('**/api/folders', async (call) => {
    record(call.request());
    await server.hold;
    if (server.refuseFolder)
      return call.fulfill({ status: 409, json: { error: server.refuseFolder } });
    const folder = { id: NEW_ID, name: (call.request().postDataJSON() as { name: string }).name };
    library.view = { ...library.view, folders: [...library.view.folders, folder] };
    return call.fulfill({ status: 201, json: folder });
  });
  await page.route('**/api/decks/*/folder', (call) => {
    record(call.request());
    if (server.refuseFiling)
      return call.fulfill({ status: 404, json: { error: server.refuseFiling } });
    const id = new URL(call.request().url()).pathname.split('/')[3]!;
    const { folderId } = call.request().postDataJSON() as { folderId: string | null };
    library.view = changedLibrary({ [id]: { folderId } }, library.view);
    return call.fulfill({ status: 204 });
  });
  return server;
}

async function open(page: Page, id: string) {
  await toggleOf(page, id).click();
  await expect(page.getByTestId('row-menu')).toBeVisible();
}

test('filing a deck into a folder closes the popover and returns to its ⋯', async ({
  mount,
  page,
}) => {
  const server = await stubFiling(page);
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await expect(page.getByTestId('row-menu')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(selectOf(page)).toBeFocused();
  await expect(selectOf(page)).toHaveAccessibleName('Folder for Ship smaller');
  await expect(selectOf(page).locator('option')).toHaveText([
    'No folder',
    'Leadership',
    'Onboarding',
  ]);

  await moveTo(page, FOLDER.onboarding);

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggleOf(page, DECK.shipSmaller)).toBeFocused();
  expect(server.sent).toEqual([
    {
      method: 'PUT',
      path: `/api/decks/${DECK.shipSmaller}/folder`,
      body: { folderId: FOLDER.onboarding },
    },
  ]);
  await open(page, DECK.shipSmaller);
  await expect(selectOf(page)).toHaveValue(FOLDER.onboarding);
  await moveTo(page, '');
  await expect.poll(() => server.sent.at(-1)?.body).toEqual({ folderId: null });
});

test('arrow keys in the select file nothing until Move', async ({ mount, page }) => {
  const server = await stubFiling(page);
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await expect(moveButton(page)).toHaveCount(0);

  await selectOf(page).press('ArrowDown');
  await selectOf(page).press('ArrowDown');

  await expect(selectOf(page)).toHaveValue(FOLDER.onboarding);
  await expect(moveButton(page)).toHaveAccessibleName('Move Ship smaller to the folder');
  await settle(page);
  expect(server.sent).toEqual([]);
  await expect(page.getByTestId('row-menu')).toBeVisible();

  await moveButton(page).click();

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  expect(server.sent.map((each) => each.body)).toEqual([{ folderId: FOLDER.onboarding }]);
});

test('filing a deck into a new folder makes it first', async ({ mount, page }) => {
  const server = await stubFiling(page);
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await expect(fieldOf(page)).toHaveAttribute('placeholder', 'New folder, then Enter');

  await fieldOf(page).fill('Talks');
  await fieldOf(page).press('Enter');

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggleOf(page, DECK.shipSmaller)).toBeFocused();
  await expect(page.getByTestId('folder-rail')).toContainText('Talks1');
  expect(server.sent).toEqual([
    { method: 'POST', path: '/api/folders', body: { name: 'Talks' } },
    { method: 'PUT', path: `/api/decks/${DECK.shipSmaller}/folder`, body: { folderId: NEW_ID } },
  ]);
});

test('Enter pressed twice makes one folder', async ({ mount, page }) => {
  const server = await stubFiling(page);
  const answer = gate();
  server.hold = answer.opened;
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await fieldOf(page).fill('Talks');

  await fieldOf(page).press('Enter');
  await fieldOf(page).press('Enter');
  await expect.poll(() => server.sent.length).toBe(1);
  await settle(page);
  expect(server.sent).toHaveLength(1);

  answer.release();
  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  expect(server.sent.map((each) => each.method)).toEqual(['POST', 'PUT']);
});

test('a name already in use keeps what was typed and files nothing', async ({ mount, page }) => {
  const server = await stubFiling(page);
  server.refuseFolder = 'You already have a folder called "Leadership".';
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await fieldOf(page).fill('Leadership');

  await fieldOf(page).press('Enter');

  await expect(section(page).getByRole('alert')).toHaveText(server.refuseFolder);
  await expect(fieldOf(page)).toHaveValue('Leadership');
  await expect(fieldOf(page)).toBeFocused();
  expect(server.sent.map((each) => each.method)).toEqual(['POST']);
});

test('when the folder is made and filing fails, the folder stays and the message shows', async ({
  mount,
  page,
}) => {
  const server = await stubFiling(page);
  server.refuseFiling = 'Deck not found';
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await fieldOf(page).fill('Talks');

  await fieldOf(page).press('Enter');

  await expect(page.getByTestId('decks-move-error')).toHaveText('Deck not found');
  await expect(page.getByTestId('folder-rail')).toContainText('Talks0');
  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggleOf(page, DECK.shipSmaller)).toBeFocused();
  await open(page, DECK.shipSmaller);
  await expect(selectOf(page).locator('option')).toContainText(['Talks']);
  await expect(selectOf(page)).toHaveValue('');
});

test('a filing that fails closes the popover, so the message is in view on a phone', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const server = await stubFiling(page);
  server.refuseFiling = 'Folder not found';
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);

  await moveTo(page, FOLDER.onboarding);

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(page.getByTestId('decks-move-error')).toHaveText('Folder not found');
  await expect(page.getByTestId('decks-move-error')).toBeInViewport({ ratio: 1 });
  await expect(toggleOf(page, DECK.shipSmaller)).toBeFocused();
});

test('a deck inside another says which folder it follows', async ({ mount, page }) => {
  await stubFiling(page);
  await mount(<DecksPage />, route);
  await page.getByRole('button', { name: 'Decks inside Q4 platform review' }).click();

  await open(page, DECK.appendix);

  await expect(section(page)).toHaveText('FolderFollows “Q4 platform review”, in Leadership.');
  await expect(section(page).locator('select, input')).toHaveCount(0);
});

test('a deck inside a parent in no folder names no folder', async ({ mount, page }) => {
  await stubFiling(page, changedLibrary({ [DECK.review]: { folderId: null } }));
  await mount(<DecksPage />, route);
  await page.getByRole('button', { name: 'Decks inside Q4 platform review' }).click();

  await open(page, DECK.stories);

  await expect(section(page)).toHaveText('FolderFollows “Q4 platform review”.');
});

test('a parent says its decks move too', async ({ mount, page }) => {
  await stubFiling(page);
  await mount(<DecksPage />, route);

  await open(page, DECK.review);

  await expect(section(page)).toContainText('Its 2 decks move too');
  await expect(selectOf(page)).toHaveValue(FOLDER.leadership);
});

test('only a shared deck says the owner doesn’t see the folder', async ({ mount, page }) => {
  await stubFiling(page);
  await mount(<DecksPage />, route);
  await open(page, DECK.shipSmaller);
  await expect(selectOf(page)).toBeVisible();
  await expect(section(page)).not.toContainText(OWNER_LINE);
  await page.keyboard.press('Escape');

  await open(page, DECK.onboarding);

  await expect(section(page)).toContainText(OWNER_LINE);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('a 60-character folder name stays inside the popover on a phone', async ({
    mount,
    page,
  }) => {
    const name = 'Customer conference talks and workshops for the next two yrs';
    await page.setViewportSize({ width: 360, height: 740 });
    await stubFiling(page, {
      ...decksLibrary,
      folders: [{ id: FOLDER.leadership, name }, decksLibrary.folders[1]!],
    });
    await mount(<DecksPage />, route);

    await open(page, DECK.review);

    await expect(selectOf(page).locator('option:checked')).toHaveText(name);
    const popover = page.getByTestId('row-menu');
    expect(await popover.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
      true,
    );
    expect((await selectOf(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await fieldOf(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

test('a deck whose parent isn’t in the answer still opens its ⋯', async ({ mount, page }) => {
  await stubFiling(page, changedLibrary({ [DECK.shipSmaller]: { parentId: 'Gone00000000' } }));
  await mount(<DecksPage />, route);

  await open(page, DECK.shipSmaller);

  await expect(section(page)).toHaveText('FolderFollows the deck it is inside.');
  const inside = page.getByRole('combobox', { name: 'Inside a deck' });
  await expect(inside).toHaveValue('Gone00000000');
  await expect(inside.locator('option:checked')).toHaveText('The deck it is inside');
});
