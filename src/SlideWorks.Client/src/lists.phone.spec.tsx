import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from './AppRoutes';
import { PHONE, expectTouchSize, fontsLoaded, pageWidth } from './test-support/phone';
import { decksLibrary } from './test-support/fixtures/screens';
import { LONG, TITLE, admin, inside, openRoute } from './test-support/phoneRoutes';
import { stubApi } from './test-support/stubApi';

const LISTS = [
  { path: '/decks', row: '[data-testid="deck-row"]', link: '[data-testid="deck-title"]' },
  { path: '/templates', row: 'tr[data-template-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks', row: 'tr[data-playbook-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks/pages', row: 'tr[data-page-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/admin/users', row: '[data-testid="admin-user-row"]', link: 'button' },
];

test.describe('on a phone', () => {
  test.use(PHONE);

  for (const { path, row, link } of LISTS) {
    test(`${path} keeps each row's actions on a 360 px screen`, async ({ mount, page }) => {
      await openRoute(mount, page, path, 360);
      const action = page.locator(row).first().locator(link).first();

      await inside(action, 360);
    });
  }
});

// The lists by name: the Decks page holds two of them.
const EVERY_LIST = [
  { name: 'Decks', path: '/decks', row: '[data-testid="deck-row"]' },
  { name: 'Shared with you', path: '/decks', row: '[data-testid="shared-row"]' },
  { name: 'Templates', path: '/templates', row: 'tr[data-template-id]' },
  { name: 'Playbooks', path: '/playbooks', row: 'tr[data-playbook-id]' },
  { name: 'Pages', path: '/playbooks/pages', row: 'tr[data-page-id]' },
  { name: 'People', path: '/admin/users', row: '[data-testid="admin-user-row"]' },
];

// Every link and button in every row, wholly on the screen and not cut off by a box that scrolls or hides it.
async function expectEveryButton(page: Page, row: string, width: number) {
  const controls = page.locator(row).locator('a, button');
  await expect(controls.first()).toBeVisible();
  for (const control of await controls.all()) {
    if (await control.isVisible()) await inside(control, width);
  }
}

const tablesHide = (page: Page) =>
  page
    .locator('table')
    .evaluateAll((all) =>
      Math.max(...all.map((table) => table.scrollWidth - table.parentElement!.clientWidth)),
    );

test.describe('Lists_Between768And899Px_ShouldShowCardsWithEveryButton', () => {
  for (const { name, path, row } of EVERY_LIST) {
    test(name, async ({ mount, page }) => {
      await openRoute(mount, page, path, 768);
      await expect(page.locator(row).first()).toBeVisible();
      await fontsLoaded(page);

      for (const width of [768, 800, 844, 899]) {
        await page.setViewportSize({ width, height: 740 });
        await expect(page.locator(row).first()).toHaveCSS('display', 'flex');
        expect(await pageWidth(page)).toBeLessThanOrEqual(width);
        expect(await tablesHide(page)).toBeLessThanOrEqual(0);
        await expectEveryButton(page, row, width);
      }
    });
  }
});

test.describe('Lists_From900Px_ShouldShowTablesThatFit', () => {
  for (const touch of [false, true]) {
    test.describe(touch ? 'by touch' : 'with a mouse', () => {
      test.use({ hasTouch: touch });

      for (const { name, path, row } of EVERY_LIST) {
        test(name, async ({ mount, page }) => {
          await openRoute(mount, page, path, 900);
          await expect(page.locator(row).first()).toBeVisible();
          await fontsLoaded(page);

          for (const width of [900, 1023, 1280]) {
            await page.setViewportSize({ width, height: 740 });
            await expect(page.locator(row).first()).toHaveCSS('display', 'table-row');
            expect(await pageWidth(page)).toBeLessThanOrEqual(width);
            expect(await tablesHide(page)).toBeLessThanOrEqual(0);
            await expectEveryButton(page, row, width);
          }
        });
      }
    });
  }
});

for (const { path, row } of LISTS) {
  // Wider than a phone the table stays a table, and nothing in it is cut off.
  for (const width of [900, 1024, 1280]) {
    test(`${path} shows the whole table at ${width} px`, async ({ mount, page }) => {
      await openRoute(mount, page, path, width, false);
      await expect(page.locator(row).first()).toBeVisible();
      await fontsLoaded(page);

      await expect(page.locator(row).first()).toHaveCSS('display', 'table-row');
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      const hidden = await page
        .locator('table')
        .first()
        .evaluate((table) => table.scrollWidth - table.parentElement!.clientWidth);
      expect(hidden).toBeLessThanOrEqual(0);
    });
  }
}

test('/playbooks keeps the missing warning at 900 px, where Parts is hidden', async ({
  mount,
  page,
}) => {
  await openRoute(mount, page, '/playbooks', 900, false);

  await expect(page.getByTestId('playbook-row-missing-narrow').first()).toBeVisible();
  await expect(page.getByTestId('playbook-row-missing').first()).toBeHidden();
});

for (const path of ['/playbooks', '/decks']) {
  test(`${path} tables line up and do not scroll sideways at 900 px`, async ({ mount, page }) => {
    await openRoute(mount, page, path, 900, false);
    const tables = page.locator('table');
    await expect(tables.first()).toBeVisible();
    await fontsLoaded(page);

    for (const table of await tables.all()) {
      const { hidden, paddings } = await table.evaluate((element) => ({
        hidden: element.scrollWidth - element.parentElement!.clientWidth,
        paddings: [...element.querySelectorAll('thead th, tbody td')].map(
          (cell) => getComputedStyle(cell).paddingLeft,
        ),
      }));
      expect(hidden).toBeLessThanOrEqual(0);
      expect(new Set(paddings).size).toBe(1);
    }
  });
}

test.describe('RevokeAccess_WhenAsked_ShouldNameThePerson', () => {
  for (const width of [360, 900]) {
    test(`at ${width} px`, async ({ mount, page }) => {
      await openRoute(mount, page, '/admin/users', width);
      const revocable = page
        .getByTestId('admin-user-row')
        .filter({ has: page.getByTestId('admin-revoke') })
        .first();
      // By id: asking takes the Revoke button away, which is how the row was found.
      const id = await revocable.getAttribute('data-user-id');
      const row = page.locator(`[data-user-id="${id}"]`);

      await row.getByTestId('admin-revoke').click();

      const question = row.getByText(`Revoke ${LONG}'s access?`);
      await inside(question, width);
      await expect(row.getByTestId('admin-revoke-cancel')).toBeFocused();
      await inside(row.getByTestId('admin-revoke-cancel'), width);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      expect(await tablesHide(page)).toBeLessThanOrEqual(0);
    });
  }
});

const NAMES = [
  { name: 'Decks', path: '/decks', link: '[data-testid="deck-row"] [data-testid="deck-title"]' },
  {
    name: 'Shared with you',
    path: '/decks',
    link: '[data-testid="shared-row"] [data-testid="deck-title"]',
  },
  { name: 'Templates', path: '/templates', link: 'a[data-testid="template-name"]' },
  { name: 'Playbooks', path: '/playbooks', link: 'a[data-testid="playbook-row-name"]' },
  { name: 'Pages', path: '/playbooks/pages', link: 'a[data-testid="pages-row-name"]' },
];

// How far the middle of a link's words is from the middle of its box.
const offCentre = (link: Element) => {
  const words = document.createRange();
  words.selectNodeContents(link);
  const text = words.getBoundingClientRect();
  const box = link.getBoundingClientRect();
  return Math.abs(text.top + text.height / 2 - (box.top + box.height / 2));
};

test.describe('ListName_OnATouchScreen_ShouldBeEasyToTap', () => {
  test.use({ hasTouch: true });

  for (const { name, path, link } of NAMES) {
    test(name, async ({ mount, page }) => {
      await openRoute(mount, page, path, 360, false);
      const first = page.locator(link).first();
      await expect(first).toBeVisible();
      await fontsLoaded(page);

      for (const width of [360, 820]) {
        await page.setViewportSize({ width, height: 740 });
        await expectTouchSize(first);
        // No higher than a finger needs, so the card grows no more than that.
        const box = (await first.boundingBox())!;
        expect(box.height).toBeLessThanOrEqual(44.5);
        expect(await first.evaluate(offCentre)).toBeLessThanOrEqual(2);
      }
    });
  }
});

// Folders, pins, a family and shared rows among own ones, with names that have nowhere to break.
const grouped = {
  ...decksLibrary,
  folders: decksLibrary.folders.map((folder) => ({ ...folder, name: LONG })),
  decks: decksLibrary.decks.map((row) => ({ ...row, title: TITLE, subtitle: LONG })),
  sharedWithMe: decksLibrary.sharedWithMe.map((row) => ({
    ...row,
    title: TITLE,
    ownerName: LONG,
    through: LONG,
  })),
};

async function expectEachTouchSize(page: Page, testIds: string[]) {
  for (const testId of testIds) {
    const all = page.getByTestId(testId);
    await expect(all.first()).toBeVisible();
    for (const control of await all.all()) await expectTouchSize(control);
  }
}

test.describe('on a touch tablet', () => {
  test.use({ hasTouch: true });

  for (const width of [820, 900, 1180]) {
    test(`/decks folder, pin, family and menu controls are 44 px at ${width} px`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 820 });
      await stubApi(page, { '/api/me': { json: admin }, '/api/decks': { json: grouped } });
      await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
      await fontsLoaded(page);
      const beside = width >= 1152;

      await page.getByTestId('family-toggle').click();
      await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
      await expectEachTouchSize(page, [
        'family-toggle',
        'decks-section',
        'pin-toggle',
        'row-menu-toggle',
        'deck-present',
        'deck-title',
        'folder-new',
        ...(beside ? ['folder-option'] : []),
      ]);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      if (width >= 900) {
        expect(await tablesHide(page)).toBeLessThanOrEqual(0);
        await expectEveryButton(page, 'tr[data-deck-id]', width);
      }

      await page.getByTestId('folder-new').click();
      await expectEachTouchSize(page, ['folder-name']);
      await page.keyboard.press('Escape');
      if (beside) await page.getByTestId('folder-option').nth(1).click();
      else await page.getByRole('combobox', { name: 'Folder' }).selectOption({ index: 1 });
      await expectEachTouchSize(page, ['folder-actions']);
    });
  }
});

test('a hidden column label is held by its column heading', async ({ mount, page }) => {
  await openRoute(mount, page, '/playbooks', 1024, false);
  const table = page.locator('table');
  await expect(table).toBeVisible();

  // The label is positioned absolutely: its own heading has to hold it, or it sits outside the scroll box.
  const holder = await table
    .locator('thead .sr-only')
    .evaluate((label: HTMLElement) => label.offsetParent?.tagName);

  expect(holder).toBe('TH');
});

test.describe('RowActions_OnATouchScreen_ShouldEachBe44PxApart', () => {
  test.use({ hasTouch: true });

  for (const { name, path, row } of EVERY_LIST.filter(({ path }) =>
    path.startsWith('/playbooks'),
  )) {
    test(name, async ({ mount, page }) => {
      await openRoute(mount, page, path, 900);
      await expect(page.locator(row).first()).toBeVisible();
      await fontsLoaded(page);

      let pairs = 0;
      for (const item of await page.locator(row).all()) {
        const edit = item.getByRole('link', { name: /^(Edit|View) / });
        await expectTouchSize(edit);
        const duplicate = item.getByRole('button', { name: /^Duplicate / });
        if ((await duplicate.count()) === 0) continue;
        pairs += 1;
        await expectTouchSize(duplicate);
        const [a, b] = [(await edit.boundingBox())!, (await duplicate.boundingBox())!];
        const apart = a.y + a.height <= b.y || a.x + a.width <= b.x;
        expect(apart).toBe(true);
      }
      expect(pairs).toBeGreaterThan(0);
    });
  }
});

test.describe('DeckSearch_OnATouchScreen_ShouldBe44PxHigh', () => {
  test.use({ hasTouch: true });

  for (const width of [360, 900]) {
    test(`at ${width} px`, async ({ mount, page }) => {
      await openRoute(mount, page, '/decks', width);
      await expectTouchSize(page.getByTestId('decks-search'));
    });
  }
});
