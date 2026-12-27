import { test, expect } from '@playwright/experimental-ct-react';
import trashSample from '@contracts/screens/decks-trash.json' with { type: 'json' };
import { AppRoutes } from '../AppRoutes';
import type { DeckTrashView } from '../api/types';
import { GoTo } from '../test-support/GoTo';
import { LocationProbe } from '../test-support/LocationProbe';
import { NavigationTypeProbe } from '../test-support/NavigationTypeProbe';
import { flatLibrary, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { DeckTrashPage } from './DeckTrashPage';

const at = { hooksConfig: { route: '/decks/trash' } };
const trash: DeckTrashView = {
  decks: [
    {
      id: 'RestoreDeck01',
      title: 'Team planning',
      deletedLabel: 'Deleted 2 min ago',
      decksInside: [],
    },
    {
      id: 'RestoreDeck02',
      title: 'Quarterly review',
      deletedLabel: 'Deleted yesterday',
      decksInside: [],
    },
  ],
};
const restorePath = '/api/decks/RestoreDeck01/restore';

const subject = () => (
  <LocationProbe>
    <NavigationTypeProbe />
    <DeckTrashPage />
  </LocationProbe>
);

const app = () => (
  <LocationProbe>
    <NavigationTypeProbe />
    <GoTo>
      <AppRoutes />
    </GoTo>
  </LocationProbe>
);

test('Trash_WhenUsingScreenContract_ShouldRenderServerLabelsUnchanged', async ({ mount, page }) => {
  const view = trashSample satisfies DeckTrashView;
  await stubApi(page, { '/api/decks/trash': { json: view } });
  await mount(subject(), at);

  await expect(page.getByTestId('deleted-deck-row')).toHaveCount(1);
  await expect(page.getByTestId('deleted-deck-row')).toContainText('Planning draft');
  await expect(page.getByTestId('deck-deleted-label')).toHaveText('Deleted 5 min ago');
  await expect(page.getByTestId('deck-restore')).toHaveAccessibleName(
    'Restore all 2: "Planning draft" and the decks inside it',
  );
});

test('Trash_WhenLoaded_ShouldShowDeletedDecksAndSharingWarning', async ({ mount, page }) => {
  await stubApi(page, { '/api/decks/trash': { json: trash } });
  await mount(subject(), at);

  const rows = page.getByTestId('deleted-deck-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Team planning');
  await expect(rows.nth(0).getByTestId('deck-deleted-label')).toHaveText('Deleted 2 min ago');
  await expect(rows.nth(1)).toContainText('Quarterly review');
  await expect(rows.nth(1).getByTestId('deck-deleted-label')).toHaveText('Deleted yesterday');
  await expect(rows.nth(0).getByTestId('deck-restore')).toHaveAccessibleName(
    'Restore deck "Team planning"',
  );
  await expect(rows.nth(1).getByTestId('deck-restore')).toHaveAccessibleName(
    'Restore deck "Quarterly review"',
  );
  await expect(page.getByTestId('deck-trash-page')).toContainText(
    'Only you can see decks in Trash. Restoring a deck also restores its previous sharing and links.',
  );
  await expect(page.getByTestId('trash-back')).toHaveAttribute('href', '/decks');
  await expect(page.getByTestId('trash-loading')).toHaveCount(0);
  await expect(rows.getByRole('link')).toHaveCount(0);
});

test('Trash_WhenReadIsPending_ShouldShowLoadingUntilRowsArrive', async ({ mount, page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/decks/trash', async (route) => {
    await gate;
    await route.fulfill({ json: trash });
  });
  await mount(subject(), at);
  try {
    await expect(page.getByTestId('trash-loading')).toHaveText('Loading Trash…');
    await expect(page.getByTestId('deleted-deck-row')).toHaveCount(0);
    await expect(page.getByTestId('trash-empty')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.getByTestId('deleted-deck-row')).toHaveCount(2);
  await expect(page.getByTestId('trash-loading')).toHaveCount(0);
});

test('Trash_WhenEmpty_ShouldShowEmptyStateAndBackLink', async ({ mount, page }) => {
  await stubApi(page, { '/api/decks/trash': { json: { decks: [] } satisfies DeckTrashView } });
  await mount(subject(), at);

  await expect(page.getByTestId('trash-empty')).toContainText('Trash is empty');
  await expect(page.getByTestId('deck-restore')).toHaveCount(0);
  await page.getByTestId('trash-back').click();
  await expect(page.getByTestId('location')).toHaveText('/decks');
});

test('Trash_WhenReadFails_ShouldShowServerMessage', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/decks/trash': {
      status: 500,
      json: { error: 'trash_unavailable', message: "Trash couldn't be loaded. Try again." },
    },
  });
  await mount(subject(), at);

  await expect(page.getByTestId('trash-error')).toHaveText("Trash couldn't be loaded. Try again.");
  await expect(page.getByTestId('trash-loading')).toHaveCount(0);
  await expect(page.getByTestId('trash-empty')).toHaveCount(0);
});

test('Trash_WhenReadCannotConnect_ShouldShowConnectionFailure', async ({ mount, page }) => {
  await stubApi(page, { '/api/decks/trash': 'network-down' });
  await mount(subject(), at);

  await expect(page.getByTestId('trash-error')).toHaveText(
    "Couldn't load Trash. Check your connection and try again.",
  );
});

test('Trash_WhenCancelledOrEscaped_ShouldReturnFocusWithoutRestoring', async ({ mount, page }) => {
  const requests: string[] = [];
  await stubApi(page, { '/api/decks/trash': { json: trash } });
  await page.route('**/api/decks/*/restore', async (route) => {
    requests.push(route.request().method());
    await route.fulfill({ status: 204 });
  });
  await mount(subject(), at);
  const trigger = page.getByTestId('deck-restore').nth(1);
  await trigger.click();

  const dialog = page.getByTestId('deck-restore-dialog');
  const cancel = page.getByTestId('deck-restore-cancel');
  const confirm = page.getByTestId('deck-restore-confirm');
  await expect(dialog).toHaveAccessibleName('Restore "Quarterly review"?');
  await expect(dialog).toContainText(
    'Restoring also restores this deck’s previous sharing and links.',
  );
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText('/decks/trash');
  expect(requests).toEqual([]);
});

test('Trash_WhenConfirmed_ShouldPostConfirmationAndReplaceWithRestoredDeck', async ({
  mount,
  page,
}) => {
  const requests: { method: string; body: unknown; contentType: string | undefined }[] = [];
  await stubApi(page, { '/api/decks/trash': { json: trash } });
  await page.route(`**${restorePath}`, async (route) => {
    const request = route.request();
    requests.push({
      method: request.method(),
      body: request.postDataJSON(),
      contentType: request.headers()['content-type'],
    });
    await route.fulfill({ status: 204 });
  });
  await mount(subject(), at);
  await page.getByTestId('deck-restore').first().click();
  await expect(page.getByTestId('deck-restore-confirm')).toHaveAccessibleName(
    'Restore deck "Team planning"',
  );
  await page.getByTestId('deck-restore-confirm').click();

  await expect(page.getByTestId('location')).toHaveText('/decks/RestoreDeck01');
  await expect(page.getByTestId('navigation-type')).toHaveText('REPLACE');
  expect(requests).toEqual([
    { method: 'POST', body: { confirmed: true }, contentType: 'application/json' },
  ]);
});

test('Trash_WhenRestoreIsPending_ShouldBlockDoubleSubmitAndClosing', async ({ mount, page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const requests: unknown[] = [];
  await stubApi(page, { '/api/decks/trash': { json: trash } });
  await page.route(`**${restorePath}`, async (route) => {
    requests.push(route.request().postDataJSON());
    await gate;
    await route.fulfill({ status: 204 });
  });
  await mount(subject(), at);
  await page.getByTestId('deck-restore').first().click();
  const confirm = page.getByTestId('deck-restore-confirm');
  const cancel = page.getByTestId('deck-restore-cancel');

  try {
    await confirm.evaluate((button) => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveText('Restoring…');
    await expect(cancel).toBeDisabled();
    await expect.poll(() => requests.length).toBe(1);
    await page.keyboard.press('Escape');
    await cancel.dispatchEvent('click');
    await confirm.dispatchEvent('click');
    await expect(page.getByTestId('deck-restore-dialog')).toBeVisible();
    await expect(page.getByTestId('location')).toHaveText('/decks/trash');
  } finally {
    release();
  }
  await expect(page.getByTestId('location')).toHaveText('/decks/RestoreDeck01');
  expect(requests).toEqual([{ confirmed: true }]);
});

test('Trash_WhenRestoreFails_ShouldFocusInlineErrorAndAllowRetry', async ({ mount, page }) => {
  let requests = 0;
  await stubApi(page, { '/api/decks/trash': { json: trash } });
  await page.route(`**${restorePath}`, async (route) => {
    requests += 1;
    await route.fulfill(
      requests === 1
        ? {
            status: 500,
            json: {
              error: 'restore_failed',
              message: "This deck couldn't be restored. Try again.",
            },
          }
        : { status: 204 },
    );
  });
  await mount(subject(), at);
  await page.getByTestId('deck-restore').first().click();
  await page.getByTestId('deck-restore-confirm').click();

  const error = page.getByTestId('deck-restore-error');
  await expect(error).toHaveText("This deck couldn't be restored. Try again.");
  await expect(error).toBeFocused();
  await expect(page.getByTestId('deck-restore-confirm')).toBeEnabled();
  await expect(page.getByTestId('deck-restore-cancel')).toBeEnabled();
  await expect(page.getByTestId('location')).toHaveText('/decks/trash');
  await page.getByTestId('deck-restore-confirm').click();
  await expect(page.getByTestId('location')).toHaveText('/decks/RestoreDeck01');
  expect(requests).toBe(2);
});

test('Trash_WhenRestoreCannotConnect_ShouldKeepDialogAndShowFailure', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/decks/trash': { json: trash },
    [restorePath]: 'network-down',
  });
  await mount(subject(), at);
  await page.getByTestId('deck-restore').first().click();
  await page.getByTestId('deck-restore-confirm').click();

  await expect(page.getByTestId('deck-restore-error')).toHaveText(
    "Couldn't restore this deck. Check your connection and try again.",
  );
  await expect(page.getByTestId('deck-restore-dialog')).toBeVisible();
  await page.getByTestId('deck-restore-cancel').click();
  await expect(page.getByTestId('deck-restore').first()).toBeFocused();
});

test('Trash_WhenOpenedFromLibrary_ShouldUseRealRouteAndReturnToLibrary', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/decks': { json: flatLibrary },
    '/api/decks/trash': { json: trash },
  });
  await mount(app(), { hooksConfig: { route: '/decks' } });
  await page.getByTestId('decks-trash').click();

  await expect(page.getByTestId('deck-trash-page')).toBeVisible();
  await expect(page.getByTestId('deleted-deck-row')).toHaveCount(2);
  await expect(page.getByTestId('location')).toHaveText('/decks/trash');
  await page.getByTestId('trash-back').click();
  await expect(page.getByTestId('decks-page')).toBeVisible();
  await expect(page.getByTestId('location')).toHaveText('/decks');
});

test('Trash_WhenRestoreCompletesAfterLeaving_ShouldNotNavigateBack', async ({ mount, page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/decks': { json: flatLibrary },
    '/api/decks/trash': { json: trash },
  });
  await page.route(`**${restorePath}`, async (route) => {
    await gate;
    await route.fulfill({ status: 204 });
  });
  await mount(app(), at);
  await page.getByTestId('goto-path').fill('/decks');
  await page.getByTestId('deck-restore').first().click();
  const response = page.waitForResponse(`**${restorePath}`);
  await page.getByTestId('deck-restore-confirm').click();

  try {
    await expect(page.getByTestId('deck-restore-confirm')).toBeDisabled();
    await page.getByTestId('goto').dispatchEvent('click');
    await expect(page.getByTestId('decks-page')).toBeVisible();
    await expect(page.getByTestId('deck-restore-dialog')).toHaveCount(0);
  } finally {
    release();
  }
  await response;
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await expect(page.getByTestId('location')).toHaveText('/decks');
  await expect(page.getByTestId('decks-page')).toBeVisible();
});

test('Trash_WhenDecksCameTogether_ShouldShowOneRowAndRestoreThemAsOne', async ({ mount, page }) => {
  const posts: string[] = [];
  const family: DeckTrashView = {
    decks: [
      { ...trash.decks[0], decksInside: ['Session 2', 'Session 1'] },
      { ...trash.decks[1], decksInside: ['Notes'] },
    ],
  };
  await stubApi(page, { '/api/decks/trash': { json: family } });
  await page.route('**/api/decks/*/restore', async (route) => {
    posts.push(new URL(route.request().url()).pathname);
    await route.fulfill({ status: 204 });
  });
  await mount(subject(), at);
  const rows = page.getByTestId('deleted-deck-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('with 2 decks inside');
  await expect(rows.nth(1)).toContainText('with 1 deck inside');
  await expect(rows.nth(1).getByTestId('deck-restore')).toHaveText('Restore all 2');
  const restore = rows.nth(0).getByTestId('deck-restore');
  await expect(restore).toHaveText('Restore all 3');
  await expect(restore).toHaveAccessibleName(
    'Restore all 3: "Team planning" and the decks inside it',
  );
  await restore.click();

  const dialog = page.getByRole('dialog', { name: 'Restore "Team planning"?' });
  await expect(dialog).toContainText(
    'These 3 decks will return to your library. Restoring also restores their previous sharing and links.',
  );
  await expect(dialog.getByRole('listitem')).toHaveText(['Session 2', 'Session 1']);
  await expect(page.getByTestId('deck-restore-cancel')).toBeFocused();
  await expect(page.getByTestId('deck-restore-confirm')).toHaveText('Restore all 3');
  await page.getByTestId('deck-restore-confirm').click();

  await expect(page.getByTestId('location')).toHaveText('/decks/RestoreDeck01');
  expect(posts).toEqual([restorePath]);
});

test('Trash_WhenAnOlderServerLeavesOutDecksInside_ShouldShowEachDeckAlone', async ({
  mount,
  page,
}) => {
  const decks = trash.decks.map((deck) => ({ ...deck, decksInside: undefined }));
  await stubApi(page, { '/api/decks/trash': { json: { decks } } });
  await mount(subject(), at);

  await expect(page.getByTestId('deleted-deck-row')).toHaveCount(2);
  await expect(page.getByTestId('deck-restore').first()).toHaveText('Restore');
});
