import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { SharingSummary } from '../../../api/types';
import { decksLibrary } from '../../../test-support/fixtures/screens';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

type Answer = { status?: number; json: unknown };

const both: SharingSummary = { level: 'named', viewerCount: 3, teamCount: 2 };
const after = changedLibrary({
  [DECK.board]: { parentId: DECK.review, hiddenParentId: null, folderId: null },
});
const moved = (newAccess: SharingSummary | null): Answer => ({
  json: {
    parentId: DECK.review,
    previousParentId: null,
    previousFolderId: FOLDER.leadership,
    newAccess,
  },
});

// The first move answers with `first`, and an Undo with `next`, once `held` lets it.
async function move(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  {
    first = moved(both),
    next = moved(null),
    held = Promise.resolve(),
    url = '/decks',
    before = decksLibrary,
    then = after,
  } = {},
) {
  const library = await stubLibrary(page, before);
  const sent: unknown[] = [];
  await page.route('**/api/decks/*/parent', async (request) => {
    sent.push(request.request().postDataJSON());
    const answer = sent.length === 1 ? first : next;
    if (sent.length === 2) await held;
    await request.fulfill({ status: answer.status ?? 200, json: answer.json });
  });
  await mount(<DecksPage />, { hooksConfig: { route: url } });
  // The first read is over before the next one is given its answer.
  await expect(toggle(page)).toBeVisible();
  library.view = then;
  await toggle(page).click();
  await page.getByRole('combobox', { name: 'Inside a deck' }).selectOption(DECK.review);
  await page.getByRole('button', { name: /^Move .* inside the deck$/ }).click();
  return { library, sent };
}

const notice = (page: Page) => page.getByTestId('shared-notice');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const toggle = (page: Page) =>
  page.locator(`tr[data-deck-id="${DECK.board}"]`).getByTestId('row-menu-toggle');

const WHO: [string, SharingSummary, string][] = [
  ['a link', { level: 'link', viewerCount: 3, teamCount: 1 }, 'anyone with the link'],
  ['teams', { level: 'named', viewerCount: 0, teamCount: 2 }, '2 teams'],
  ['people', { level: 'named', viewerCount: 1, teamCount: 0 }, '1 person'],
  ['teams and people', both, '2 teams and 3 people'],
];
for (const [name, access, who] of WHO) {
  test(`the notice names who the parent is open to: ${name}`, async ({ mount, page }) => {
    await move(mount, page, { first: moved(access) });

    await expect(page.getByRole('status').filter({ has: undo(page) })).toHaveCount(1);
    await expect(notice(page).locator('p')).toHaveText([
      `“Board update” is now shared with ${who}`,
      'It’s inside “Q4 platform review”.',
    ]);
  });
}

test('no notice when nobody gained access', async ({ mount, page }) => {
  const { library, sent } = await move(mount, page, { first: moved(null) });

  // The move is over: sent, read again, and the row's ⋯ usable.
  await expect.poll(() => library.reads).toBe(2);
  await expect(toggle(page)).toBeFocused();
  expect(sent).toHaveLength(1);
  await expect(notice(page)).toHaveCount(0);
});

test('Undo sends the previous parent and folder, and the notice goes', async ({ mount, page }) => {
  const { library, sent } = await move(mount, page);
  await expect(notice(page)).toBeVisible();
  library.view = changedLibrary({ [DECK.board]: { hiddenParentId: null } });

  await undo(page).click();

  await expect(notice(page)).toHaveCount(0);
  expect(sent[1]).toEqual({
    parentId: null,
    folderId: FOLDER.leadership,
    fromParentId: DECK.review,
  });
  await expect(toggle(page)).toBeFocused();
});

test('an Undo that fails shows the server’s words and keeps the notice', async ({
  mount,
  page,
}) => {
  await move(mount, page, { next: { status: 404, json: { error: 'Folder not found' } } });

  await undo(page).click();

  // Once on the page, and inside the status that reads it out.
  await expect(page.getByText('Folder not found')).toHaveCount(1);
  await expect(page.getByRole('status').filter({ has: undo(page) })).toContainText(
    'Folder not found',
  );
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(undo(page)).toBeFocused();
});

const withoutLeadership = { ...after, folders: after.folders.slice(1) };

test('Undo to a folder deleted since sends no folder', async ({ mount, page }) => {
  const { library, sent } = await move(mount, page);
  await expect(notice(page)).toBeVisible();
  library.view = withoutLeadership;

  await undo(page).click();

  await expect(notice(page)).toHaveCount(0);
  expect(sent[1]).toEqual({ parentId: null, folderId: null, fromParentId: DECK.review });
});

test('after Undo is refused for the folder, the next press works', async ({ mount, page }) => {
  // The folder goes between Undo's look at the library and its move.
  const { library, sent } = await move(mount, page, {
    next: { status: 404, json: { error: 'Folder not found' } },
  });
  await page.route('**/api/decks/*/parent', (request) => {
    if (sent.length === 0) return request.fallback();
    const body = request.request().postDataJSON() as { folderId: string | null };
    sent.push(body);
    if (body.folderId === null) return request.fulfill({ json: moved(null).json });
    library.view = withoutLeadership;
    return request.fulfill({ status: 404, json: { error: 'Folder not found' } });
  });
  await expect(notice(page)).toBeVisible();

  await undo(page).click();
  await expect(page.getByTestId('shared-notice-error')).toHaveText('Folder not found');
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'false');
  await undo(page).click();

  await expect(notice(page)).toHaveCount(0);
  expect(sent.slice(1)).toEqual([
    { parentId: null, folderId: FOLDER.leadership, fromParentId: DECK.review },
    { parentId: null, folderId: null, fromParentId: DECK.review },
  ]);
});

test('Undo pressed twice sends one request', async ({ mount, page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  const { sent } = await move(mount, page, { held });

  await undo(page).click();
  await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
  await undo(page).click({ force: true });
  release();

  await expect(notice(page)).toHaveCount(0);
  expect(sent).toHaveLength(2);
});

test('with the row’s folder closed, the notice is at the end and Undo brings the row back', async ({
  mount,
  page,
}) => {
  // The parent is in another folder than the one open, so the deck leaves the screen when it goes inside.
  const elsewhere = changedLibrary({ [DECK.review]: { folderId: FOLDER.onboarding } }, after);
  const { library } = await move(mount, page, {
    url: `/decks?folder=${FOLDER.leadership}`,
    then: elsewhere,
  });
  await expect(notice(page)).toBeVisible();
  await expect(toggle(page)).toHaveCount(0);
  await expect(page.locator('table [data-testid="shared-notice"]')).toHaveCount(0);
  library.view = decksLibrary;

  await undo(page).click();

  await expect(notice(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
});

test('Dismiss puts the notice away and focuses the row’s ⋯', async ({ mount, page }) => {
  await move(mount, page);

  await page.getByRole('button', { name: 'Dismiss' }).click();

  await expect(notice(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('a 120-character title fits the notice on a phone', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const title = ''.padEnd(120, 'quarterlyreview');
    const long = { [DECK.board]: { title } };
    await move(mount, page, {
      before: changedLibrary(long),
      then: changedLibrary(long, after),
    });
    await expect(notice(page)).toContainText(title);

    const box = (await notice(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    for (const button of [undo(page), page.getByRole('button', { name: 'Dismiss' })]) {
      const size = (await button.boundingBox())!;
      expect(size.height).toBeGreaterThanOrEqual(44);
      expect(size.x + size.width).toBeLessThanOrEqual(box.x + box.width);
    }
  });
});

for (const width of [360, 320]) {
  test(`with 200 % text at ${width} px, Undo and ✕ stay in view and the words scroll`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    const long = { [DECK.board]: { title: ''.padEnd(120, 'quarterly review ') } };
    await move(mount, page, {
      before: changedLibrary(long),
      then: changedLibrary(long, after),
    });
    await expect(notice(page)).toBeVisible();

    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

    for (const button of [undo(page), page.getByRole('button', { name: 'Dismiss' })]) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    expect((await notice(page).boundingBox())!.height).toBeLessThanOrEqual(740 * 0.6 + 1);
    const words = await page
      .getByTestId('shared-notice-words')
      .evaluate((element) => ({ all: element.scrollHeight, shown: element.clientHeight }));
    expect(words.all).toBeGreaterThan(words.shown);
    expect(words.shown).toBeGreaterThan(60);
  });
}

test('screenshot: the shared notice on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await move(mount, page);
  await expect(notice(page)).toBeVisible();

  await expect(page).toHaveScreenshot('shared-notice-phone.png');
});
