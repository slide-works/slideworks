import { test, expect } from '@playwright/experimental-ct-react';
import { LocationProbe } from '../../test-support/LocationProbe';
import { DeleteDeckButton } from './DeleteDeckButton';

const id = 'DeleteDeck01';
const title = 'Team planning';
const path = `/api/decks/${id}`;
const at = { hooksConfig: { route: `/decks/${id}` } };

const NO_DECKS = {};

const subject = (onDeleted: () => void, deckId = id) => (
  <LocationProbe>
    <DeleteDeckButton
      key={deckId}
      id={deckId}
      title={title}
      decksInside={[]}
      source={NO_DECKS}
      reread={() => Promise.resolve()}
      onDeleted={onDeleted}
    />
  </LocationProbe>
);

test('DeleteDeckButton_WhenCancelledOrEscaped_ShouldRestoreFocusWithoutRequest', async ({
  mount,
  page,
}) => {
  const requests: string[] = [];
  await page.route('**/api/decks/**', async (route) => {
    requests.push(route.request().method());
    await route.fulfill({ status: 204 });
  });
  const deleted: string[] = [];
  await mount(
    subject(() => deleted.push(id)),
    at,
  );
  const trigger = page.getByTestId('deck-delete');
  await expect(trigger).toHaveAccessibleName('Delete deck "Team planning"');
  await trigger.click();

  const dialog = page.getByRole('dialog', { name: 'Delete "Team planning"?' });
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  const confirm = page.getByTestId('deck-delete-confirm');
  await expect(dialog).toBeVisible();
  await expect(confirm).toHaveClass(/\bbtn-danger\b/);
  await expect(confirm).toHaveCSS('background-color', 'rgb(192, 54, 44)');
  await expect(dialog).toContainText('removed for everyone');
  await expect(dialog).toContainText('shared links will stop working');
  await expect(dialog).toContainText('move to Trash');
  await expect(dialog).toContainText('Only the owner can restore it from Trash');
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(cancel).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText(`/decks/${id}`);
  expect(requests).toEqual([]);
  expect(deleted).toEqual([]);
});

test('DeleteDeckButton_WhenConfirmed_ShouldSendConfirmationAndCallOnDeleted', async ({
  mount,
  page,
}) => {
  const requests: { method: string; path: string; body: unknown; contentType: string }[] = [];
  await page.route(`**${path}`, async (route) => {
    const request = route.request();
    requests.push({
      method: request.method(),
      path: new URL(request.url()).pathname,
      body: request.postDataJSON(),
      contentType: request.headers()['content-type'],
    });
    await route.fulfill({ status: 204 });
  });
  const deleted: string[] = [];
  await mount(
    subject(() => deleted.push(id)),
    at,
  );
  await page.getByTestId('deck-delete').click();
  await expect(page.getByTestId('deck-delete-confirm')).toHaveAccessibleName(
    'Delete deck "Team planning"',
  );
  await page.getByTestId('deck-delete-confirm').click();

  await expect.poll(() => deleted).toEqual([id]);
  expect(requests).toEqual([
    {
      method: 'DELETE',
      path: '/api/decks/DeleteDeck01',
      body: { confirmed: true },
      contentType: 'application/json',
    },
  ]);
});

test('DeleteDeckButton_WhenPending_ShouldBlockDuplicateSubmissionsAndClosing', async ({
  mount,
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: unknown[] = [];
  await page.route(`**${path}`, async (route) => {
    requests.push(route.request().postDataJSON());
    await gate;
    await route.fulfill({ status: 204 });
  });
  const deleted: string[] = [];
  await mount(
    subject(() => deleted.push(id)),
    at,
  );
  await page.getByTestId('deck-delete').click();
  const confirm = page.getByTestId('deck-delete-confirm');
  const dialog = page.getByRole('dialog');
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });

  try {
    await confirm.evaluate((button) => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveText('Deleting…');
    await expect(cancel).toBeDisabled();
    await expect.poll(() => requests.length).toBe(1);
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await cancel.dispatchEvent('click');
    await confirm.dispatchEvent('click');
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('location')).toHaveText(`/decks/${id}`);
    expect(deleted).toEqual([]);
  } finally {
    release();
  }

  await expect.poll(() => deleted).toEqual([id]);
  expect(requests).toEqual([{ confirmed: true }]);
});

test('DeleteDeckButton_WhenServerFails_ShouldKeepErrorInDialogAndAllowRetry', async ({
  mount,
  page,
}) => {
  const requests: unknown[] = [];
  await page.route(`**${path}`, async (route) => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) {
      await route.fulfill({
        status: 500,
        json: { error: 'delete_failed', message: "The deck couldn't be deleted. Try again." },
      });
    } else {
      await route.fulfill({ status: 204 });
    }
  });
  const deleted: string[] = [];
  await mount(
    subject(() => deleted.push(id)),
    at,
  );
  await page.getByTestId('deck-delete').click();
  await page.getByTestId('deck-delete-confirm').click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveText("The deck couldn't be deleted. Try again.");
  await expect(page.getByTestId('location')).toHaveText(`/decks/${id}`);
  await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeEnabled();
  await expect(page.getByTestId('deck-delete-confirm')).toBeEnabled();
  expect(deleted).toEqual([]);
  await page.getByTestId('deck-delete-confirm').click();

  await expect.poll(() => deleted).toEqual([id]);
  expect(requests).toEqual([{ confirmed: true }, { confirmed: true }]);
});

test('DeleteDeckButton_WhenReopenedAfterFailure_ShouldStartWithFreshDialogState', async ({
  mount,
  page,
}) => {
  await page.route(`**${path}`, (route) =>
    route.fulfill({ status: 500, json: { error: 'Try deleting again.' } }),
  );
  const deleted: string[] = [];
  await mount(
    subject(() => deleted.push(id)),
    at,
  );
  await page.getByTestId('deck-delete').click();
  await page.getByTestId('deck-delete-confirm').click();
  await expect(page.getByRole('alert')).toHaveText('Try deleting again.');
  await page.getByTestId('deck-delete-cancel').click();
  await expect(page.getByTestId('deck-delete-dialog')).toHaveCount(0);

  await page.getByTestId('deck-delete').click();

  await expect(page.getByTestId('deck-delete-dialog')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('deck-delete-confirm')).toBeEnabled();
  await expect(page.getByTestId('deck-delete-confirm')).toHaveText('Delete deck');
  await expect(page.getByTestId('deck-delete-cancel')).toBeFocused();
  expect(deleted).toEqual([]);
});

test('DeleteDeckButton_WhenDeckChangesBeforeCompletion_ShouldCallOriginalCallbackWithoutChangingNewDeck', async ({
  mount,
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let oldAnswered = false;
  await page.route(`**${path}`, async (route) => {
    await gate;
    await route.fulfill({ status: 204 });
    oldAnswered = true;
  });
  await page.route('**/api/decks/OtherDeck02', (route) =>
    route.fulfill({ status: 500, json: { error: "The new deck couldn't be deleted." } }),
  );
  const deleted: string[] = [];
  const component = await mount(
    subject(() => deleted.push(id)),
    at,
  );
  await page.getByTestId('deck-delete').click();
  const sent = page.waitForRequest(`**${path}`);
  await page.getByTestId('deck-delete-confirm').click();
  await sent;

  try {
    await component.update(subject(() => deleted.push('OtherDeck02'), 'OtherDeck02'));
    await page.getByTestId('deck-delete').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByTestId('deck-delete-confirm')).toBeEnabled();
  } finally {
    release();
  }

  await expect.poll(() => oldAnswered).toBe(true);
  await expect.poll(() => deleted).toEqual([id]);
  await page.getByTestId('deck-delete-confirm').click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    "The new deck couldn't be deleted.",
  );
  await expect(page.getByTestId('location')).toHaveText(`/decks/${id}`);
  expect(deleted).toEqual([id]);
});

test('DeleteDeckButton_WhenDecksAreInside_ShouldListAndSendOnlyTheCallersOwn', async ({
  mount,
  page,
}) => {
  const bodies: unknown[] = [];
  await page.route(`**${path}`, async (route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await mount(
    <DeleteDeckButton
      id={id}
      title={title}
      decksInside={[
        { id: 'Inside01', title: 'Session 1', mine: true },
        { id: 'Theirs01', title: 'Their session', mine: false },
        { id: 'Inside02', title: 'Session 2', mine: true },
        { id: 'Theirs02', title: 'Their notes', mine: false },
      ]}
      source={NO_DECKS}
      reread={() => Promise.resolve()}
      onDeleted={() => {}}
    />,
    at,
  );
  await page.getByTestId('deck-delete').click();

  const dialog = page.getByRole('dialog', {
    name: 'Delete “Team planning” and the 2 decks inside it?',
  });
  await expect(dialog).toContainText('3 decks will move to Trash.');
  await expect(dialog).toContainText(
    '2 decks inside belong to other people. They will be taken out, not deleted.',
  );
  await expect(dialog.getByRole('listitem')).toHaveText(['Session 1', 'Session 2']);
  const confirm = page.getByTestId('deck-delete-confirm');
  await expect(confirm).toHaveText('Delete 3 decks');
  await expect(confirm).toHaveAccessibleName(
    'Delete 3 decks: "Team planning" and the decks inside it',
  );
  await confirm.click();

  await expect.poll(() => bodies).toEqual([{ confirmed: true, inside: ['Inside01', 'Inside02'] }]);
});
