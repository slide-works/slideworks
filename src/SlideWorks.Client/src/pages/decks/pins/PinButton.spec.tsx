import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DECK, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { gate } from '../../../test-support/gate';
import { DecksPage } from '../../DecksPage';

const route = { hooksConfig: { route: '/decks' } };

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
) {
  const library = await stubLibrary(page);
  const sent: { path: string; body: unknown }[] = [];
  await page.route('**/api/decks/*/pin', (request) => {
    sent.push({
      path: new URL(request.request().url()).pathname,
      body: request.request().postDataJSON(),
    });
    return request.fulfill({ status: 204 });
  });
  await mount(<DecksPage />, route);
  return { library, sent };
}

const starIn = (page: Page, section: string, id: string) =>
  page.locator(`[data-section="${section}"] tr[data-deck-id="${id}"]`).getByTestId('pin-toggle');

test('pinning moves the deck to Pinned, and the focus goes with its star', async ({
  mount,
  page,
}) => {
  const { library, sent } = await open(mount, page);
  const star = starIn(page, 'rest', DECK.board);
  await expect(star).toHaveAccessibleName('Pin Board update');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toHaveText('☆');
  library.view = changedLibrary({ [DECK.board]: { pinned: true } });

  await star.click();

  const pinned = starIn(page, 'pinned', DECK.board);
  await expect(pinned).toBeFocused();
  await expect(pinned).toHaveAttribute('aria-pressed', 'true');
  await expect(pinned).toHaveText('★');
  await expect(star).toHaveCount(0);
  expect(sent).toEqual([{ path: `/api/decks/${DECK.board}/pin`, body: { pinned: true } }]);
});

test('unpinning takes the deck out of Pinned and keeps the focus on its star', async ({
  mount,
  page,
}) => {
  const { library, sent } = await open(mount, page);
  const pinned = starIn(page, 'pinned', DECK.shipSmaller);
  await expect(pinned).toHaveAttribute('aria-pressed', 'true');
  library.view = changedLibrary({ [DECK.shipSmaller]: { pinned: false } });

  await pinned.press('Enter');

  const star = starIn(page, 'rest', DECK.shipSmaller);
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(pinned).toHaveCount(0);
  expect(sent).toEqual([{ path: `/api/decks/${DECK.shipSmaller}/pin`, body: { pinned: false } }]);
});

test('a shared deck is pinned like any other', async ({ mount, page }) => {
  const { library, sent } = await open(mount, page);
  const star = page.locator(`tr[data-deck-id="${DECK.onboarding}"]`).getByTestId('pin-toggle');
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  library.view = changedLibrary({ [DECK.onboarding]: { pinned: true } });

  await star.click();

  await expect(starIn(page, 'pinned', DECK.onboarding)).toBeFocused();
  expect(sent).toEqual([{ path: `/api/decks/${DECK.onboarding}/pin`, body: { pinned: true } }]);
});

test('the stars are off while a pin is out', async ({ mount, page }) => {
  await open(mount, page);
  const held = gate();
  await page.route('**/api/decks/*/pin', async (request) => {
    await held.opened;
    await request.fulfill({ status: 204 });
  });
  const star = starIn(page, 'rest', DECK.board);

  await star.click();

  await expect(star).toBeDisabled();
  await expect(starIn(page, 'pinned', DECK.shipSmaller)).toBeDisabled();
  held.release();
  await expect(star).toBeFocused();
});

test('a pin that fails says why and leaves the star as it was', async ({ mount, page }) => {
  await open(mount, page);
  await page.route('**/api/decks/*/pin', (request) =>
    request.fulfill({ status: 404, json: { error: 'Deck not found' } }),
  );
  const star = starIn(page, 'rest', DECK.board);

  await star.click();

  await expect(page.getByTestId('decks-move-error')).toHaveText('Deck not found');
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
});
