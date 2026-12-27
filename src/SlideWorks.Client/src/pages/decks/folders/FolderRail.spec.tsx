import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../../../api/types';
import { LocationProbe } from '../../../test-support/LocationProbe';
import { decksLibrary } from '../../../test-support/fixtures/screens';
import { gate, settle } from '../../../test-support/gate';
import { DECK, FOLDER, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

const at = (route = '/decks') => ({ hooksConfig: { route } });
const app = (
  <LocationProbe>
    <DecksPage />
  </LocationProbe>
);
const NEW_ID = 'fld_NewFolder001';
const LONG = 'Customer conference talks and workshops for the next two yrs';

const rail = (page: Page) => page.getByTestId('folder-rail');
const option = (page: Page, name: string) =>
  rail(page)
    .getByTestId('folder-option')
    .filter({ has: page.getByText(name, { exact: true }) });
const location = (page: Page) => page.getByTestId('location');

type Sent = { method: string; path: string; body: unknown };

// The folder routes, keeping the library the way the server would. `refuse` answers every call with its words.
async function stubFolders(page: Page, view: DecksLibraryView = decksLibrary) {
  const library = await stubLibrary(page, view);
  const server = {
    library,
    sent: [] as Sent[],
    refuse: null as string | null,
    hold: Promise.resolve(),
  };
  await page.route(/\/api\/folders(\/[^/]+)?$/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const body = request.postDataJSON() as { name: string } | null;
    server.sent.push({ method: request.method(), path, body });
    await server.hold;
    if (server.refuse) return route.fulfill({ status: 409, json: { error: server.refuse } });
    const id = path.split('/')[3] ?? NEW_ID;
    const others = library.view.folders.filter((folder) => folder.id !== id);
    if (request.method() === 'DELETE') {
      library.view = { ...library.view, folders: others };
      return route.fulfill({ status: 204 });
    }
    const folder = { id, name: body!.name };
    library.view = { ...library.view, folders: [...others, folder] };
    return route.fulfill({ status: request.method() === 'POST' ? 201 : 200, json: folder });
  });
  return server;
}

const openActions = async (page: Page, item: 'Rename' | 'Delete folder') => {
  await rail(page).getByTestId('folder-actions').click();
  await page.getByRole('menuitem', { name: item }).click();
};

test('the rail lists All decks, each folder and No folder, with their counts', async ({
  mount,
  page,
}) => {
  await stubFolders(page);
  await mount(app, at());

  await expect(rail(page).getByTestId('folder-option')).toHaveText([
    'All decks4',
    'Leadership4',
    'Onboarding1',
    'No folder1',
  ]);
  await expect(option(page, 'Leadership')).toHaveAttribute('data-folder-drop', FOLDER.leadership);
  await expect(option(page, 'No folder')).toHaveAttribute('data-folder-drop', 'none');
  await expect(option(page, 'All decks')).not.toHaveAttribute('data-folder-drop');
});

test('opening a folder shows its decks and puts it in the address', async ({ mount, page }) => {
  await stubFolders(page);
  await mount(app, at());
  await expect(option(page, 'All decks')).toHaveAttribute('aria-current', 'true');
  await page.getByTestId('decks-search').fill('q4');
  await expect(rail(page).getByTestId('folder-option')).toHaveCount(4);
  await expect(rail(page).locator('[aria-current]')).toHaveCount(0);

  await option(page, 'Onboarding').click();

  await expect(location(page)).toHaveText(`/decks?folder=${FOLDER.onboarding}`);
  await expect(option(page, 'Onboarding')).toHaveAttribute('aria-current', 'true');
  await expect(rail(page).locator('[aria-current]')).toHaveCount(1);
  await expect(page.getByTestId('decks-search')).toHaveValue('');
  await expect(page.locator(`tr[data-deck-id="${DECK.onboarding}"]`)).toHaveCount(1);
  await expect(page.locator(`tr[data-deck-id="${DECK.review}"]`)).toHaveCount(0);
});

test('a new folder is made in place and opens', async ({ mount, page }) => {
  const server = await stubFolders(page);
  await mount(app, at());

  await page.getByTestId('folder-new').click();
  const field = page.getByRole('textbox', { name: 'New folder name' });
  await expect(field).toBeFocused();
  await field.fill('Talks');
  await field.press('Enter');

  await expect(location(page)).toHaveText(`/decks?folder=${NEW_ID}`);
  await expect(option(page, 'Talks')).toHaveAttribute('aria-current', 'true');
  await expect(option(page, 'Talks')).toBeFocused();
  await expect(page.getByTestId('folder-name')).toHaveCount(0);
  await expect(page.getByTestId('folder-empty')).toBeVisible();
  expect(server.sent).toEqual([{ method: 'POST', path: '/api/folders', body: { name: 'Talks' } }]);
});

test('a new folder whose list can’t be read again is not opened later', async ({ mount, page }) => {
  await stubFolders(page);
  await mount(app, at());
  await page.getByTestId('folder-new').click();
  await page.getByTestId('folder-name').fill('Talks');
  let down = true;
  await page.route('**/api/decks', (route) =>
    down ? route.abort('connectionrefused') : route.fallback(),
  );
  await page.route('**/api/decks/*/pin', (route) => route.fulfill({ status: 204 }));

  await page.getByTestId('folder-name').press('Enter');
  await expect(page.getByTestId('decks-error')).toBeVisible();
  await expect(page.getByTestId('folder-new')).toBeFocused();
  down = false;
  const star = page.locator(`tr[data-deck-id="${DECK.board}"]`).getByTestId('pin-toggle');
  await star.click();

  await expect(option(page, 'Talks')).toHaveCount(1);
  await expect(location(page)).toHaveText('/decks');
  await expect(star).toBeFocused();
});

test('Enter pressed twice sends one request', async ({ mount, page }) => {
  const server = await stubFolders(page);
  const answer = gate();
  server.hold = answer.opened;
  await mount(app, at());
  await page.getByTestId('folder-new').click();
  const field = page.getByTestId('folder-name');
  await field.fill('Talks');

  await field.press('Enter');
  await field.press('Enter');
  await expect.poll(() => server.sent.length).toBe(1);
  await settle(page);
  expect(server.sent).toHaveLength(1);

  answer.release();
  await expect(option(page, 'Talks')).toHaveAttribute('aria-current', 'true');
  expect(server.sent).toHaveLength(1);
});

test('Esc cancels a new folder and sends nothing', async ({ mount, page }) => {
  const server = await stubFolders(page);
  await mount(app, at());
  await page.getByTestId('folder-new').click();
  await page.getByTestId('folder-name').fill('Talks');

  await page.getByTestId('folder-name').press('Escape');

  await expect(page.getByTestId('folder-new')).toBeFocused();
  await expect(page.getByTestId('folder-name')).toHaveCount(0);
  expect(server.sent).toEqual([]);
});

test('a name already in use shows the server’s words and keeps what was typed', async ({
  mount,
  page,
}) => {
  const server = await stubFolders(page);
  server.refuse = 'You already have a folder called "leadership".';
  await mount(app, at());
  await page.getByTestId('folder-new').click();
  const field = page.getByTestId('folder-name');
  await field.fill('leadership');

  await field.press('Enter');

  await expect(rail(page).getByRole('alert')).toHaveText(server.refuse);
  await expect(field).toHaveValue('leadership');
  await expect(field).toBeFocused();
  await expect(field).toHaveAccessibleDescription(server.refuse);
  await expect(location(page)).toHaveText('/decks');

  server.refuse = null;
  await field.fill('Leads');
  await field.press('Enter');
  await expect(option(page, 'Leads')).toHaveAttribute('aria-current', 'true');
});

test('the open folder can be renamed', async ({ mount, page }) => {
  const server = await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  await expect(rail(page).getByTestId('folder-actions')).toHaveCount(1);
  await expect(rail(page).getByTestId('folder-actions')).toHaveAccessibleName(
    'Actions for folder Leadership',
  );

  await openActions(page, 'Rename');
  const field = page.getByRole('textbox', { name: 'Rename folder Leadership' });
  await expect(field).toHaveValue('Leadership');
  await field.fill('Board');
  await field.press('Enter');

  await expect(option(page, 'Board')).toHaveAttribute('aria-current', 'true');
  await expect(rail(page).getByTestId('folder-actions')).toBeFocused();
  expect(server.sent).toEqual([
    { method: 'PUT', path: `/api/folders/${FOLDER.leadership}`, body: { name: 'Board' } },
  ]);
});

test('Esc leaves a folder’s name as it was', async ({ mount, page }) => {
  const server = await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  await openActions(page, 'Rename');

  await page.getByTestId('folder-name').press('Escape');

  await expect(rail(page).getByTestId('folder-actions')).toBeFocused();
  await expect(option(page, 'Leadership')).toBeVisible();
  expect(server.sent).toEqual([]);
});

test('deleting a folder says what stays, then opens All decks', async ({ mount, page }) => {
  const server = await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));

  await openActions(page, 'Delete folder');
  const dialog = page.getByRole('dialog', { name: 'Delete the folder “Leadership”?' });
  await expect(dialog).toHaveAccessibleDescription('Its 4 decks stay, in No folder.');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(rail(page).getByTestId('folder-actions')).toBeFocused();
  expect(server.sent).toEqual([]);

  await openActions(page, 'Delete folder');
  await page.getByRole('button', { name: 'Delete folder Leadership' }).click();

  await expect(location(page)).toHaveText('/decks');
  await expect(option(page, 'All decks')).toHaveAttribute('aria-current', 'true');
  await expect(option(page, 'All decks')).toBeFocused();
  await expect(option(page, 'Leadership')).toHaveCount(0);
  await expect(page.getByTestId('folder-delete-dialog')).toHaveCount(0);
  expect(server.sent).toEqual([
    { method: 'DELETE', path: `/api/folders/${FOLDER.leadership}`, body: null },
  ]);
});

test('a folder that can’t be deleted keeps the dialog and shows why', async ({ mount, page }) => {
  const server = await stubFolders(page);
  server.refuse = 'Folder not found';
  await mount(app, at(`/decks?folder=${FOLDER.onboarding}`));
  await openActions(page, 'Delete folder');
  const dialog = page.getByTestId('folder-delete-dialog');
  await expect(dialog).toContainText('Its 1 deck stays, in No folder.');

  await dialog.getByTestId('folder-delete-confirm').click();

  await expect(dialog.getByRole('alert')).toHaveText('Folder not found');
  await expect(location(page)).toHaveText(`/decks?folder=${FOLDER.onboarding}`);
});

test('with the last deck deleted, its folder can still be renamed and deleted', async ({
  mount,
  page,
}) => {
  await stubFolders(page, { ...decksLibrary, decks: [], sharedWithMe: [] });
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));

  await openActions(page, 'Rename');
  await page.getByTestId('folder-name').fill('Board');
  await page.getByTestId('folder-name').press('Enter');
  await expect(option(page, 'Board')).toHaveText('Board0');

  await openActions(page, 'Delete folder');
  await expect(page.getByTestId('folder-delete-dialog')).toContainText('It has no decks in it.');
  await page.getByTestId('folder-delete-confirm').click();
  await expect(option(page, 'Board')).toHaveCount(0);
  await expect(option(page, 'Onboarding')).toHaveCount(1);
});

const many: DecksLibraryView = {
  ...decksLibrary,
  folders: [
    ...decksLibrary.folders,
    ...Array.from({ length: 58 }, (_, index) => ({
      id: `fld_Many${String(index).padStart(8, '0')}`,
      name: `Series ${index + 1}`,
    })),
  ],
};

test('with 60 folders the rail scrolls and the list stays in place', async ({ mount, page }) => {
  await stubFolders(page, many);
  await mount(app, at());
  await expect(rail(page).getByTestId('folder-option')).toHaveCount(62);
  const table = page.getByTestId('decks-table');
  const before = await table.boundingBox();

  const sizes = await rail(page).evaluate((element) => ({
    inside: element.scrollHeight,
    shown: element.clientHeight,
    screen: window.innerHeight,
  }));
  expect(sizes.inside).toBeGreaterThan(sizes.shown);
  expect(sizes.shown).toBeLessThan(sizes.screen);
  await option(page, 'Series 58').scrollIntoViewIfNeeded();

  await expect(option(page, 'Series 58')).toBeInViewport();
  expect(await table.boundingBox()).toEqual(before);
});

const long: DecksLibraryView = {
  ...decksLibrary,
  folders: [{ id: FOLDER.leadership, name: LONG }, decksLibrary.folders[1]!],
};
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('a 60-character name fits the rail and the dialog', async ({ mount, page }) => {
  expect(LONG).toHaveLength(60);
  await stubFolders(page, long);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  await expect(option(page, LONG)).toBeVisible();
  const railBox = (await rail(page).boundingBox())!;
  const actions = (await rail(page).getByTestId('folder-actions').boundingBox())!;
  expect(railBox.width).toBe(208);
  expect(actions.x + actions.width).toBeLessThanOrEqual(railBox.x + railBox.width);
  expect(await rail(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
    true,
  );

  await openActions(page, 'Delete folder');
  const dialog = page.getByTestId('folder-delete-dialog');
  await expect(dialog).toContainText(LONG);
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('a 60-character name fits the select and the dialog on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubFolders(page, long);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  const select = page.getByRole('combobox', { name: 'Folder', exact: true });
  await expect(select).toHaveValue(FOLDER.leadership);
  await expect(rail(page).getByTestId('folder-actions')).toBeInViewport({ ratio: 1 });
  expect(await fits(page)).toBe(true);

  await openActions(page, 'Delete folder');
  await expect(page.getByTestId('folder-delete-confirm')).toBeInViewport({ ratio: 1 });
  expect(await fits(page)).toBe(true);
});

test('on a phone the select does what the rail does', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const server = await stubFolders(page);
  await mount(app, at());
  const select = page.getByRole('combobox', { name: 'Folder', exact: true });
  await expect(select.locator('option')).toHaveText([
    'All decks (4)',
    'Leadership (4)',
    'Onboarding (1)',
    'No folder (1)',
  ]);
  await expect(rail(page).getByTestId('folder-option')).toHaveCount(0);

  await select.selectOption(FOLDER.onboarding);
  await expect(location(page)).toHaveText(`/decks?folder=${FOLDER.onboarding}`);
  await expect(page.locator(`tr[data-deck-id="${DECK.onboarding}"]`)).toHaveCount(1);
  await expect(page.locator(`tr[data-deck-id="${DECK.review}"]`)).toHaveCount(0);

  await page.getByTestId('decks-search').fill('q4');
  await expect(select).toHaveValue('');
  await select.selectOption(FOLDER.onboarding);
  await expect(page.getByTestId('decks-search')).toHaveValue('');
  await expect(select).toHaveValue(FOLDER.onboarding);

  await openActions(page, 'Rename');
  await page.getByTestId('folder-name').fill('Starters');
  await page.getByTestId('folder-name').press('Enter');
  await expect(select.locator('option:checked')).toHaveText('Starters (1)');

  await openActions(page, 'Delete folder');
  await page.getByTestId('folder-delete-confirm').click();
  await expect(location(page)).toHaveText('/decks');
  await expect(select).toBeFocused();

  await page.getByTestId('folder-new').click();
  await page.getByTestId('folder-name').fill('Talks');
  await page.getByTestId('folder-name').press('Enter');
  await expect(location(page)).toHaveText(`/decks?folder=${NEW_ID}`);
  await expect(select).toHaveValue(NEW_ID);
  expect(server.sent.map((each) => each.method)).toEqual(['PUT', 'DELETE', 'POST']);
});

test('screenshot: the folder rail beside an open folder', async ({ mount, page }) => {
  await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  await expect(option(page, 'Leadership')).toHaveAttribute('aria-current', 'true');
  await expect(rail(page)).toHaveScreenshot('folder-rail.png');
});

test('screenshot: the folder select on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.leadership}`));
  await expect(page.getByTestId('folder-actions')).toBeVisible();
  await expect(rail(page)).toHaveScreenshot('folder-select-phone.png');
});

// Asked without scrolling: a click would first bring a clipped item into view and hide the fault.
async function expectUnclipped(page: Page) {
  const item = page.getByRole('menuitem', { name: 'Delete folder' });
  await expect(item).toBeInViewport({ ratio: 1 });
  const hit = await item.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    return [
      [left + 8, top + 8],
      [right - 8, bottom - 8],
    ].map(([x, y]) => element.contains(document.elementFromPoint(x!, y!)));
  });
  expect(hit).toEqual([true, true]);
}

test('with 2 folders the whole ⋯ menu shows outside the rail', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubFolders(page);
  await mount(app, at(`/decks?folder=${FOLDER.onboarding}`));

  await rail(page).getByTestId('folder-actions').click();

  await expectUnclipped(page);
});

test('the ⋯ menu of the last of 60 folders opens above its button', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubFolders(page, many);
  await mount(app, at(`/decks?folder=${many.folders.at(-1)!.id}`));
  const actions = rail(page).getByTestId('folder-actions');
  // Down to the foot of the screen, where there is no room under the button.
  await actions.evaluate((element) => element.scrollIntoView({ block: 'end' }));

  await actions.click();

  await expectUnclipped(page);
  const menu = (await page.getByRole('menu').boundingBox())!;
  expect(menu.y + menu.height).toBeLessThanOrEqual((await actions.boundingBox())!.y);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('the folder’s ⋯ is 44 px on a phone', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await stubFolders(page);
    await mount(app, at(`/decks?folder=${FOLDER.leadership}`));

    const box = (await page.getByTestId('folder-actions').boundingBox())!;

    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});
