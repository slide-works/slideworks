import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { GoTo } from '../test-support/GoTo';
import { LocationProbe } from '../test-support/LocationProbe';
import { NavigationTypeProbe } from '../test-support/NavigationTypeProbe';
import { deckPage, flatLibrary, looks, me } from '../test-support/fixtures/screens';
import { gate, settle } from '../test-support/gate';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

const deckPath = `/api/decks/${deckPage.id}`;
const otherId = 'OtherDeck02';

for (const moveAway of [false, true]) {
  test(`DeckPage_WhenDeletionEventPrecedesResponse_Should${moveAway ? 'KeepTheNewDeck' : 'ReplaceWithLibrary'}`, async ({
    mount,
    page,
  }) => {
    const hub = await stubDeckHub(page);
    const held = gate();
    let deleting = false;
    let reads = 0;
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/looks': { json: looks },
      '/api/decks': { json: flatLibrary },
    });
    await page.route(`**${deckPath}`, async (route) => {
      if (route.request().method() === 'DELETE') {
        deleting = true;
        await held.opened;
        return route.fulfill({ status: 204 });
      }
      reads += 1;
      return deleting
        ? route.fulfill({ status: 404, json: { error: 'Deck not found.' } })
        : route.fulfill({ json: deckPage });
    });
    await page.route(`**/api/decks/${otherId}`, (route) =>
      route.request().method() === 'DELETE'
        ? route.fulfill({ status: 500, json: { error: 'Keep this deck open.' } })
        : route.fulfill({ json: { ...deckPage, id: otherId, title: 'Other deck' } }),
    );
    await mount(
      <LocationProbe>
        <NavigationTypeProbe />
        <GoTo>
          <AppRoutes />
        </GoTo>
      </LocationProbe>,
      { hooksConfig: { route: `/decks/${deckPage.id}` } },
    );
    await expect(page.getByTestId('deck-title')).toHaveText(deckPage.title);
    await expect.poll(() => hub.joined).toContain(deckPage.id);
    await expect.poll(() => reads).toBe(2);
    await page.getByTestId('deck-delete').click();
    await page.getByTestId('deck-delete-confirm').click();

    try {
      await expect.poll(() => deleting).toBe(true);
      hub.push({ type: 'deckChanged', deckId: deckPage.id });
      await expect(page.getByTestId('deck-not-found')).toBeVisible();
      await expect(page.getByTestId('deck-delete-dialog')).toHaveCount(0);
      if (moveAway) {
        await page.getByTestId('goto-path').fill(`/decks/${otherId}`);
        await page.getByTestId('goto').click();
        await expect(page.getByTestId('deck-title')).toHaveText('Other deck');
      }
    } finally {
      held.release();
    }

    if (moveAway) {
      await page.getByTestId('deck-delete').click();
      await page.getByTestId('deck-delete-confirm').click();
      await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Keep this deck open.');
      await expect(page.getByTestId('location')).toHaveText(`/decks/${otherId}`);
      await expect(page.getByTestId('navigation-type')).toHaveText('PUSH');
    } else {
      await expect(page.getByTestId('location')).toHaveText('/decks');
      await expect(page.getByTestId('navigation-type')).toHaveText('REPLACE');
    }
  });
}

test('DeckPage_WhenDecksInsideChanged_ShouldWaitForTheNewestListBeforeConfirming', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  const first = gate();
  const second = gate();
  const bodies: unknown[] = [];
  let reads = 0;
  const inside = (...titles: string[]) => titles.map((title) => ({ id: title, title, mine: true }));
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/looks': { json: looks },
    '/api/decks': { json: flatLibrary },
  });
  await page.route(`**${deckPath}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      bodies.push(route.request().postDataJSON());
      return bodies.length > 1
        ? route.fulfill({ status: 204 })
        : route.fulfill({
            status: 409,
            json: { error: 'decksInsideChanged', message: 'Look at the list and confirm again.' },
          });
    }
    const mine = (reads += 1);
    if (mine === 3) await first.opened;
    if (mine === 4) await second.opened;
    const titles = mine < 3 ? ['Old'] : mine === 3 ? ['Old', 'Newer'] : ['Old', 'Newer', 'Newest'];
    return route.fulfill({ json: { ...deckPage, decksInside: inside(...titles) } });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckPage.id}` } });
  await expect.poll(() => hub.joined).toContain(deckPage.id);
  await expect.poll(() => reads).toBe(2);
  await page.getByTestId('deck-delete').click();
  const dialog = page.getByTestId('deck-delete-dialog');
  const confirm = page.getByTestId('deck-delete-confirm');
  await expect(dialog.getByRole('listitem')).toHaveText(['Old']);

  try {
    await confirm.click();
    await expect(dialog.getByRole('alert')).toHaveText('Look at the list and confirm again.');
    await expect.poll(() => reads).toBe(3);
    await expect(confirm).toBeDisabled();
    await expect(page.getByTestId('deck-delete-cancel')).toBeEnabled();
    hub.push({ type: 'deckChanged', deckId: deckPage.id });
    await expect.poll(() => reads).toBe(4);
    // The overtaken read's answer is dropped, so there is still no new list to confirm.
    const overtaken = page.waitForResponse(`**${deckPath}`);
    first.release();
    await overtaken;
    await settle(page);
    await expect(dialog.getByRole('listitem')).toHaveText(['Old']);
    await expect(confirm).toBeDisabled();
  } finally {
    first.release();
    second.release();
  }

  await expect(dialog.getByRole('listitem')).toHaveText(['Old', 'Newer', 'Newest']);
  await confirm.click();
  await expect(page.getByTestId('decks-page')).toBeVisible();
  expect(bodies).toEqual([
    { confirmed: true, inside: ['Old'] },
    { confirmed: true, inside: ['Old', 'Newer', 'Newest'] },
  ]);
});

test('DeckPage_WhenTheListCantBeReadAgain_ShouldKeepTheDialogUntilARetryShowsIt', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  const bodies: unknown[] = [];
  let down = false;
  let failed = 0;
  let titles = ['Old'];
  await stubApi(page, {
    '/api/me': { json: me },
    '/api/looks': { json: looks },
    '/api/decks': { json: flatLibrary },
  });
  await page.route(`**${deckPath}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      bodies.push(route.request().postDataJSON());
      if (bodies.length > 1) return route.fulfill({ status: 204 });
      down = true;
      titles = ['Old', 'Newer'];
      return route.fulfill({
        status: 409,
        json: { error: 'decksInsideChanged', message: 'Look at the list and confirm again.' },
      });
    }
    if (down) {
      failed += 1;
      return route.fulfill({ status: 500, json: { error: 'The deck can’t be read.' } });
    }
    const decksInside = titles.map((title) => ({ id: title, title, mine: true }));
    return route.fulfill({ json: { ...deckPage, decksInside } });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckPage.id}` } });
  await expect.poll(() => hub.joined).toContain(deckPage.id);
  await page.getByTestId('deck-delete').click();
  const dialog = page.getByTestId('deck-delete-dialog');
  const confirm = page.getByTestId('deck-delete-confirm');
  const retry = dialog.getByRole('button', { name: /^Try again/ });

  await confirm.click();

  await expect(dialog).toContainText("Couldn't read the list again.");
  expect(failed).toBeGreaterThan(0);
  await expect(confirm).toBeDisabled();
  await expect(dialog.getByRole('listitem')).toHaveText(['Old']);
  await expect(page.getByTestId('deck-error')).toHaveCount(0);

  // Another change while Try again shows, and its read fails too.
  const failures = failed;
  const answered = page.waitForResponse(`**${deckPath}`);
  hub.push({ type: 'deckChanged', deckId: deckPage.id });
  await answered;
  await settle(page);
  expect(failed).toBeGreaterThan(failures);
  await expect(retry).toBeVisible();
  await expect(page.getByTestId('deck-error')).toHaveCount(0);

  down = false;
  await retry.click();

  await expect(dialog.getByRole('listitem')).toHaveText(['Old', 'Newer']);
  await confirm.click();
  await expect(page.getByTestId('decks-page')).toBeVisible();
  expect(bodies).toEqual([
    { confirmed: true, inside: ['Old'] },
    { confirmed: true, inside: ['Old', 'Newer'] },
  ]);
});

test('DeckPage_WhenTheDeleteDialogClosesUnread_ShouldShowALaterFailedRead', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  let down = false;
  await stubApi(page, { '/api/me': { json: me }, '/api/looks': { json: looks } });
  await page.route(`**${deckPath}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      down = true;
      return route.fulfill({
        status: 409,
        json: { error: 'decksInsideChanged', message: 'Look at the list and confirm again.' },
      });
    }
    return down
      ? route.fulfill({ status: 500, json: { error: 'The deck can’t be read.' } })
      : route.fulfill({ json: deckPage });
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckPage.id}` } });
  await expect.poll(() => hub.joined).toContain(deckPage.id);
  await page.getByTestId('deck-delete').click();
  await page.getByTestId('deck-delete-confirm').click();
  await expect(page.getByTestId('deck-delete-dialog')).toContainText("Couldn't read the list");

  await page.getByTestId('deck-delete-cancel').click();
  await expect(page.getByTestId('deck-title')).toBeVisible();
  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(page.getByTestId('deck-error')).toHaveText('The deck can’t be read.');
});
