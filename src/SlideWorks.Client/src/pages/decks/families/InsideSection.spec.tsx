import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../../../api/types';
import { decksLibrary } from '../../../test-support/fixtures/screens';
import { settle } from '../../../test-support/gate';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const HIDDEN = 'Hp6nTr2VbK8s';
const writable = changedLibrary({ [DECK.onboarding]: { access: 'write' } });

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  view: DecksLibraryView = decksLibrary,
) {
  const library = await stubLibrary(page, view);
  const sent: { path: string; body: unknown }[] = [];
  await page.route('**/api/decks/*/parent', (request) => {
    const body = request.request().postDataJSON() as { parentId: string | null };
    sent.push({ path: new URL(request.request().url()).pathname, body });
    return request.fulfill({
      json: {
        parentId: body.parentId,
        previousParentId: null,
        previousFolderId: null,
        newAccess: null,
      },
    });
  });
  await mount(<DecksPage />, route);
  await expect(page.getByTestId('decks-search')).toBeVisible();
  return { library, sent };
}

const rowOf = (page: Page, id: string) => page.locator(`tr[data-deck-id="${id}"]`).first();
const toggleOf = (page: Page, id: string) => rowOf(page, id).getByTestId('row-menu-toggle');
const openFamily = (page: Page, title: string) =>
  page.getByRole('button', { name: `Decks inside ${title}` }).click();
const select = (page: Page) => page.getByRole('combobox', { name: 'Inside a deck' });
const moveButton = (page: Page) => page.getByTestId('row-inside').getByRole('button');
// Chooses in the select, then presses Move.
const moveTo = async (page: Page, value: string) => {
  await select(page).selectOption(value);
  await moveButton(page).click();
};

test('choosing a parent moves the deck and closes the menu', async ({ mount, page }) => {
  const { library, sent } = await open(mount, page);
  library.view = changedLibrary({ [DECK.shipSmaller]: { parentId: DECK.review } });
  await toggleOf(page, DECK.shipSmaller).click();
  await expect(select(page)).toHaveValue('');

  await moveTo(page, DECK.review);

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect.poll(() => library.reads).toBe(2);
  expect(sent).toEqual([
    {
      path: `/api/decks/${DECK.shipSmaller}/parent`,
      body: { parentId: DECK.review, folderId: null, fromParentId: null },
    },
  ]);
  // The row outside Pinned, in the family that opened.
  await expect(
    page
      .locator(`[data-section="rest"] tr[data-deck-id="${DECK.shipSmaller}"]`)
      .getByTestId('row-menu-toggle'),
  ).toBeFocused();
});

test('arrow keys in the select move nothing until Move', async ({ mount, page }) => {
  const { sent } = await open(mount, page, writable);
  await toggleOf(page, DECK.shipSmaller).click();
  await expect(moveButton(page)).toHaveCount(0);
  await select(page).focus();

  await select(page).press('ArrowDown');
  await select(page).press('ArrowDown');

  await expect(select(page)).toHaveValue(DECK.onboarding);
  await expect(moveButton(page)).toHaveAccessibleName('Move Ship smaller inside the deck');
  await settle(page);
  expect(sent).toEqual([]);
  await expect(page.getByTestId('row-menu')).toBeVisible();

  await moveButton(page).click();

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  expect(sent.map((each) => each.body)).toEqual([
    { parentId: DECK.onboarding, folderId: null, fromParentId: null },
  ]);
});

test('the select offers the top-level decks that can take it, newest first', async ({
  mount,
  page,
}) => {
  await open(
    mount,
    page,
    changedLibrary({
      [DECK.onboarding]: { access: 'write' },
      // Older than the shared deck, to show that the two lists are merged.
      [DECK.review]: { updatedAt: '2026-12-25T09:00:00+00:00' },
    }),
  );
  await toggleOf(page, DECK.shipSmaller).click();

  // Not itself, the deck inside, the one in a hidden parent, or a shared deck that can only be viewed.
  await expect(select(page).locator('option')).toHaveText([
    'Not inside a deck',
    'Onboarding: week one · Alex Chen',
    'Q4 platform review',
  ]);
});

test('a deck that holds others can’t be put inside one', async ({ mount, page }) => {
  await open(mount, page);
  await toggleOf(page, DECK.review).click();

  await expect(page.getByTestId('row-inside')).toHaveText(
    'Inside a deckThis deck holds others, so it can’t go inside one.',
  );
  await expect(select(page)).toHaveCount(0);
});

test('taking a deck out keeps it in the parent’s folder', async ({ mount, page }) => {
  const { library, sent } = await open(mount, page);
  await openFamily(page, 'Q4 platform review');
  await toggleOf(page, DECK.appendix).click();
  await expect(select(page)).toHaveValue(DECK.review);
  library.view = changedLibrary({
    [DECK.appendix]: { parentId: null, folderId: FOLDER.leadership },
  });

  await moveTo(page, '');

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggleOf(page, DECK.appendix)).toBeFocused();
  expect(sent.map((each) => each.body)).toEqual([
    { parentId: null, folderId: FOLDER.leadership, fromParentId: DECK.review },
  ]);
});

test('someone else’s deck inside yours can only be taken out', async ({ mount, page }) => {
  const { library, sent } = await open(mount, page);
  await openFamily(page, 'Q4 platform review');
  await toggleOf(page, DECK.stories).click();
  const takeOut = page.getByRole('button', { name: 'Take it out of “Q4 platform review”' });
  await expect(takeOut).toBeVisible();
  await expect(select(page)).toHaveCount(0);
  library.view = changedLibrary({ [DECK.stories]: { parentId: null, canTakeOut: false } });

  await takeOut.click();

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggleOf(page, DECK.stories)).toBeFocused();
  expect(sent).toEqual([
    {
      path: `/api/decks/${DECK.stories}/parent`,
      body: { parentId: null, folderId: FOLDER.leadership, fromParentId: DECK.review },
    },
  ]);
});

test('a hidden parent is the current choice, and leaving it keeps the deck’s folder', async ({
  mount,
  page,
}) => {
  const { sent } = await open(mount, page);
  await toggleOf(page, DECK.board).click();
  await expect(select(page)).toHaveValue(HIDDEN);
  await expect(select(page).locator('option:checked')).toHaveText(
    'A deck that is no longer shared with you',
  );

  await moveTo(page, '');

  await expect
    .poll(() => sent.map((each) => each.body))
    .toEqual([{ parentId: null, folderId: FOLDER.leadership, fromParentId: HIDDEN }]);
});

test('a view-only parent is selected, and isn’t offered once the deck leaves it', async ({
  mount,
  page,
}) => {
  const inside = changedLibrary({ [DECK.appendix]: { parentId: DECK.onboarding } });
  const { library } = await open(mount, page, inside);
  await openFamily(page, 'Onboarding: week one');
  await toggleOf(page, DECK.appendix).click();
  await expect(select(page)).toHaveValue(DECK.onboarding);
  library.view = changedLibrary({ [DECK.appendix]: { parentId: null } });

  await moveTo(page, '');
  await expect(toggleOf(page, DECK.appendix)).toBeFocused();
  await toggleOf(page, DECK.appendix).click();

  await expect(select(page).locator('option')).toHaveText([
    'Not inside a deck',
    'Ship smaller',
    'Q4 platform review',
  ]);
});

test('a deck put inside someone else’s is followed to Shared with you', async ({ mount, page }) => {
  const { library } = await open(mount, page, writable);
  library.view = changedLibrary(
    { [DECK.board]: { parentId: DECK.onboarding, hiddenParentId: null, folderId: null } },
    writable,
  );
  await toggleOf(page, DECK.board).click();

  await moveTo(page, DECK.onboarding);

  const moved = page.locator(`[data-testid="row-menu-toggle"][aria-label="Group Board update"]`);
  await expect(moved).toHaveCount(1);
  await expect(moved).toBeFocused();
  await expect(page.locator('[data-section="shared"]').locator(moved)).toHaveCount(1);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('a hundred decks with long titles fit the popover on a phone', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const many = Array.from({ length: 100 }, (_, index) => ({
      ...decksLibrary.decks[0]!,
      id: `deck${String(index).padStart(8, '0')}`,
      title: `${index} `.padEnd(120, 'quarterly review '),
      pinned: false,
    }));
    await open(mount, page, { ...decksLibrary, decks: many, sharedWithMe: [] });
    await toggleOf(page, many[0]!.id).click();
    await expect(select(page).locator('option')).toHaveCount(100);

    const popover = (await page.getByTestId('row-menu').boundingBox())!;
    await select(page).selectOption(many[1]!.id);
    expect((await moveButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const box = (await select(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(popover.x);
    expect(box.x + box.width).toBeLessThanOrEqual(popover.x + popover.width);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.getByTestId('row-menu').evaluate((menu) => menu.scrollWidth - menu.clientWidth),
    ).toBe(0);
  });
});

test('screenshot: Inside a deck in the menu on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await open(mount, page, writable);
  await toggleOf(page, DECK.shipSmaller).click();
  // Both sections with a choice made, so that both Move buttons show.
  await select(page).selectOption(DECK.review);
  await page
    .getByRole('combobox', { name: 'Folder for Ship smaller' })
    .selectOption(FOLDER.leadership);

  await expect(page).toHaveScreenshot('inside-section-phone.png');
});
