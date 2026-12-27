import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { settle } from '../../../test-support/gate';
import { DECK, stubLibrary } from '../../../test-support/stubLibrary';
import { DecksPage } from '../../DecksPage';

const route = { hooksConfig: { route: '/decks' } };
const toggleOf = (page: Page, id: string) =>
  page.locator(`tr[data-deck-id="${id}"]`).getByTestId('row-menu-toggle');

test('the ⋯ popover returns focus to its button on Esc', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  const toggle = toggleOf(page, DECK.review);
  await expect(toggle).toHaveAccessibleName('Group Q4 platform review');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');

  await toggle.click();
  await expect(page.getByRole('dialog', { name: 'Group Q4 platform review' })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-testid="row-menu"]:focus-within')).toHaveCount(1);
  await page.keyboard.press('Escape');

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('a click outside closes the popover, and ⋯ closes it too', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  const toggle = toggleOf(page, DECK.review);

  await toggle.click();
  await expect(page.getByTestId('row-menu')).toBeVisible();
  await page.getByRole('heading', { name: 'Decks' }).click();
  await expect(page.getByTestId('row-menu')).toHaveCount(0);

  await toggle.click();
  await expect(page.getByTestId('row-menu')).toBeVisible();
  await toggle.click();
  await expect(page.getByTestId('row-menu')).toHaveCount(0);
});

test('Tab out of the popover closes it', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  await toggleOf(page, DECK.review).click();
  await expect(page.locator('[data-testid="row-menu"]:focus-within')).toHaveCount(1);

  // Past whatever the sections put in it.
  for (let presses = 0; presses < 20 && (await page.getByTestId('row-menu').count()); presses++) {
    await page.keyboard.press('Tab');
  }

  await expect(page.getByTestId('row-menu')).toHaveCount(0);
});

test('a search that hides the row closes its popover for good', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, route);
  await toggleOf(page, DECK.review).click();
  await expect(page.getByTestId('row-menu')).toBeVisible();

  await page.getByTestId('decks-search').fill('zzzz');
  await page.getByTestId('decks-search').fill('');

  await expect(toggleOf(page, DECK.review)).toBeVisible();
  await expect(page.getByTestId('row-menu')).toHaveCount(0);
});

for (const [width, height] of [
  [360, 640],
  [1280, 500],
]) {
  test(`the popover stays on screen at ${width} px, for a row near the bottom too`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: width!, height: height! });
    await stubLibrary(page);
    await mount(<DecksPage />, route);
    const toggle = toggleOf(page, DECK.onboarding);
    // The button at the very bottom of the screen.
    await toggle.evaluate((element) => element.scrollIntoView({ block: 'end' }));

    await toggle.click();

    const menu = page.getByTestId('row-menu');
    await expect(menu).toBeVisible();
    // Taller than the stubs make it, as it is once the sections fill it.
    await menu.evaluate((element) => (element.style.minHeight = '12rem'));
    await expect
      .poll(async () => {
        const box = (await menu.boundingBox())!;
        return (
          box.x >= 0 && box.y >= 0 && box.x + box.width <= width! && box.y + box.height <= height!
        );
      })
      .toBe(true);
    // Above the table's scroll box, not cut off by it.
    expect(
      await menu.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(box.x + 4, box.y + box.height - 4));
      }),
    ).toBe(true);
  });
}

// Every request that would change something.
async function watchWrites(page: Page) {
  const sent: string[] = [];
  await page.route('**/api/{decks,folders}{,/**}', (request) => {
    const method = request.request().method();
    if (method === 'GET') return request.fallback();
    sent.push(`${method} ${new URL(request.request().url()).pathname}`);
    return request.fulfill({ json: {} });
  });
  return sent;
}

async function mountRows(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
) {
  await stubLibrary(page);
  const sent = await watchWrites(page);
  await mount(<DecksPage />, route);
  await page.getByRole('button', { name: 'Decks inside Q4 platform review' }).click();
  return sent;
}

const ROWS = [
  ['an own row', DECK.shipSmaller],
  ['someone else’s deck inside mine', DECK.stories],
] as const;

for (const [name, id] of ROWS) {
  test(`two quick Enters on the ⋯ of ${name} send nothing`, async ({ mount, page }) => {
    const sent = await mountRows(mount, page);
    await toggleOf(page, id).focus();

    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('row-menu')).toBeFocused();
    await settle(page);
    expect(sent).toEqual([]);
  });

  test(`Enter held on the ⋯ of ${name} sends nothing`, async ({ mount, page }) => {
    const sent = await mountRows(mount, page);
    await toggleOf(page, id).focus();

    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');

    await expect(page.getByTestId('row-menu')).toBeFocused();
    await settle(page);
    expect(sent).toEqual([]);
  });
}

test('Tab goes from the popover to its first control', async ({ mount, page }) => {
  await mountRows(mount, page);
  await toggleOf(page, DECK.stories).click();
  await expect(page.getByRole('dialog', { name: 'Group Q4 customer stories' })).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(page.getByRole('button', { name: /^Take it out of/ })).toBeFocused();
});

// A key still down when the focus reaches an action repeats on it.
async function repeatOn(page: Page, action: Locator) {
  // The first press lands on the panel, which does nothing with it.
  await page.getByTestId('row-menu').focus();
  await page.keyboard.down('Enter');
  await action.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
}

test('a repeated Enter runs no action in the popover', async ({ mount, page }) => {
  const sent = await mountRows(mount, page);
  const menu = page.getByTestId('row-menu');
  const still = async () => {
    await settle(page);
    expect(sent).toEqual([]);
    await expect(menu).toHaveCount(1);
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
  };

  await toggleOf(page, DECK.stories).click();
  await repeatOn(page, menu.getByRole('button', { name: /^Take it out of/ }));
  await still();
  await page.keyboard.press('Escape');

  await toggleOf(page, DECK.shipSmaller).click();
  await menu.getByRole('combobox', { name: 'Folder for Ship smaller' }).selectOption({ index: 1 });
  await repeatOn(page, menu.getByRole('button', { name: 'Move Ship smaller to the folder' }));
  await still();
  await menu.getByTestId('folder-name').fill('Talks');
  await repeatOn(page, menu.getByTestId('folder-name'));
  await still();
  await menu.getByRole('combobox', { name: 'Inside a deck' }).selectOption(DECK.review);
  await repeatOn(page, menu.getByRole('button', { name: 'Move Ship smaller inside the deck' }));
  await still();
  await repeatOn(page, menu.getByRole('button', { name: 'Delete deck "Ship smaller"' }));
  await still();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});
