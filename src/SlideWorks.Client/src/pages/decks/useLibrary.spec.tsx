import { test, expect } from '@playwright/experimental-ct-react';
import type { Route } from 'playwright/test';
import { decksLibrary, deckCover } from '../../test-support/fixtures/screens';
import { callProp } from '../../test-support/slotProbe';
import { stubApi } from '../../test-support/stubApi';
import { DECK, changedLibrary, stubLibrary } from '../../test-support/stubLibrary';
import { DecksPage } from '../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const rail = { name: 'FolderRail' };

test('a re-read keeps the list on screen until the answer lands', async ({ mount, page }) => {
  const library = await stubLibrary(page);
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-table')).toBeVisible();
  const held: Route[] = [];
  await page.route('**/api/decks', (request) => void held.push(request));

  await callProp(page, rail, 'reload');
  await expect.poll(() => held.length).toBe(1);
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(5);
  await expect(page.getByTestId('decks-loading')).toHaveCount(0);

  await held[0]!.fulfill({ json: changedLibrary({ [DECK.review]: { title: 'Renamed' } }) });
  await expect(page.getByTestId('deck-title').filter({ hasText: 'Renamed' })).toBeVisible();
  expect(library.reads).toBeGreaterThan(0);
});

test('with two re-reads out, the newer answer wins even when it lands first', async ({
  mount,
  page,
}) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-table')).toBeVisible();
  const held: Route[] = [];
  await page.route('**/api/decks', (request) => void held.push(request));

  await callProp(page, rail, 'reload');
  await expect.poll(() => held.length).toBe(1);
  await callProp(page, rail, 'reload');
  await expect.poll(() => held.length).toBe(2);
  await held[1]!.fulfill({ json: changedLibrary({ [DECK.review]: { title: 'Newer' } }) });
  const title = page.locator(`tr[data-deck-id="${DECK.review}"]`).getByTestId('deck-title');
  await expect(title).toHaveText('Newer');

  const landed = page.waitForResponse('**/api/decks');
  await held[0]!.fulfill({ json: changedLibrary({ [DECK.review]: { title: 'Older' } }) });
  await (await landed).finished();
  // A round trip through the page, after the older answer's handlers have run.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
  await expect(title).toHaveText('Newer');
});

test('a re-read that changes one row asks for no other row’s cover again', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  const library = await stubLibrary(page);
  const asked: string[] = [];
  await stubApi(page, {});
  await page.route('**/api/decks/*/cover', (request) => {
    asked.push(new URL(request.request().url()).pathname.split('/')[3]!);
    return request.fulfill({ json: deckCover });
  });
  await mount(<DecksPage />, route);
  const loaded = page.locator('[data-testid="deck-cover"][data-state="loaded"]');
  await expect(loaded).toHaveCount(5);
  expect([...asked].sort()).toEqual(
    [DECK.shipSmaller, DECK.checklist, DECK.review, DECK.board, DECK.onboarding].sort(),
  );
  asked.length = 0;

  library.view = changedLibrary({ [DECK.review]: { title: 'Renamed' } }, decksLibrary);
  await callProp(page, rail, 'reload');

  await expect(page.getByTestId('deck-title').filter({ hasText: 'Renamed' })).toBeVisible();
  await expect.poll(() => asked).toEqual([DECK.review]);
  await expect(loaded).toHaveCount(5);
  expect(asked).toEqual([DECK.review]);
});

test('a failed re-read says so and keeps the list', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-table')).toBeVisible();
  await stubApi(page, { '/api/decks': { status: 500, json: { error: 'Something went wrong.' } } });

  await callProp(page, rail, 'reload');

  await expect(page.getByRole('alert')).toHaveText('Something went wrong.');
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(5);
});

test('a move re-reads the library without blanking it', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(5);
  const held: Route[] = [];
  await page.route('**/api/decks', (request) => void held.push(request));
  await page.route('**/api/decks/*/folder', (request) => request.fulfill({ status: 204 }));
  const board = { name: 'PinButton', deckId: DECK.board };

  await callProp(page, board, 'moves.moveToFolder', '$deck', null);

  await expect.poll(() => held.length).toBe(1);
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(5);
  await expect(page.getByTestId('decks-loading')).toHaveCount(0);
  await held[0]!.fulfill({ json: changedLibrary({ [DECK.board]: { title: 'Filed' } }) });
  await expect(page.getByTestId('deck-title').filter({ hasText: 'Filed' })).toBeVisible();
});
