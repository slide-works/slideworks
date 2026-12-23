import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { GoTo } from '../test-support/GoTo';
import { LocationProbe } from '../test-support/LocationProbe';
import { NavigationTypeProbe } from '../test-support/NavigationTypeProbe';
import { deckPage, decksLibrary, looks, me } from '../test-support/fixtures/screens';
import { gate } from '../test-support/gate';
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
      '/api/decks': { json: decksLibrary },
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
