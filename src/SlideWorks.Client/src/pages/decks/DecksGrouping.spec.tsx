import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { LocationProbe } from '../../test-support/LocationProbe';
import { AppRoutes } from '../../AppRoutes';
import { deckCover, decksLibrary, me } from '../../test-support/fixtures/screens';
import { callProp } from '../../test-support/slotProbe';
import { stubApi } from '../../test-support/stubApi';
import { DECK, FOLDER, changedLibrary, stubLibrary } from '../../test-support/stubLibrary';
import { DecksPage } from '../DecksPage';

const at = (route: string) => ({ hooksConfig: { route } });
const rowOf = (page: Page, id: string) => page.locator(`tr[data-deck-id="${id}"]`);
const idsIn = (page: Page, section: string) =>
  page
    .locator(`[data-section="${section}"] tr[data-deck-id]`)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-deck-id')));
const toggleOf = (page: Page, title: string) =>
  page.getByRole('button', { name: `Decks inside ${title}` });

test('a family opens and closes, and says when a deck inside is newer', async ({ mount, page }) => {
  await stubLibrary(
    page,
    changedLibrary({
      [DECK.appendix]: { updatedAt: '2026-12-28T00:00:00+00:00', updatedLabel: 'Just now' },
    }),
  );
  await mount(<DecksPage />, at('/decks'));

  const parent = rowOf(page, DECK.review);
  await expect(parent.getByTestId('family-count')).toHaveText('2 inside, Just now');
  const toggle = toggleOf(page, 'Q4 platform review');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, DECK.appendix)).toHaveCount(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await idsIn(page, 'rest')).toEqual([DECK.review, DECK.appendix, DECK.stories, DECK.board]);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, DECK.appendix)).toHaveCount(0);
});

for (const width of [1200, 360]) {
  test(`a deck inside starts to the right of its parent at ${width} px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubLibrary(page);
    await mount(<DecksPage />, at('/decks'));
    await toggleOf(page, 'Q4 platform review').click();
    await expect(rowOf(page, DECK.appendix)).toBeVisible();

    const startOf = async (id: string, testId: string) =>
      (await rowOf(page, id).getByTestId(testId).boundingBox())!.x;
    for (const part of ['deck-title', 'deck-cover']) {
      expect(await startOf(DECK.appendix, part)).toBeGreaterThan(await startOf(DECK.review, part));
    }
  });
}

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('the family toggle is 44 px each way on a phone, and leaves the titles in line', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 900 });
    await stubLibrary(page);
    await mount(<DecksPage />, at('/decks'));

    const box = (await toggleOf(page, 'Q4 platform review').boundingBox())!;
    expect([box.width, box.height]).toEqual([44, 44]);
    const titleStart = async (id: string) =>
      (await rowOf(page, id).getByTestId('deck-title').boundingBox())!.x;
    expect(await titleStart(DECK.review)).toBe(await titleStart(DECK.board));
  });
});

test('in a mixed table the owner shares the subtitle’s line', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));

  const owner = rowOf(page, DECK.checklist).getByTestId('shared-owner');
  await expect(owner).toHaveText('Alex Chen');
  await expect(owner.locator('..')).toHaveText('Alex Chen · Before every release');
});

test('a family with nothing newer inside says only how many', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));

  await expect(rowOf(page, DECK.review).getByTestId('family-count')).toHaveText('2 inside');
});

test('a foreign deck inside my parent fills my columns, with its owner under the title', async ({
  mount,
  page,
}) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));
  await toggleOf(page, 'Q4 platform review').click();

  const table = page.getByTestId('decks-table');
  const foreign = table.getByTestId('shared-row').filter({ hasText: 'Q4 customer stories' });
  await expect(foreign.getByTestId('shared-owner')).toHaveText('Mira Okafor');
  await expect(foreign.getByRole('cell')).toHaveCount(6);
  await expect(foreign.getByRole('cell').nth(0).getByTestId('shared-owner')).toBeVisible();
  await expect(foreign.getByRole('cell').nth(1)).toHaveText('9');
  await expect(foreign.getByRole('cell').nth(3).getByTestId('shared-access')).toHaveText(
    'Can edit',
  );
  await expect(foreign.getByTestId('row-menu-toggle')).toHaveAccessibleName(
    'Group Q4 customer stories',
  );
  await expect(foreign).not.toHaveAttribute('draggable');
  await expect(foreign).not.toHaveAttribute('data-deck-drop');
});

test('my deck inside a parent shared with me is drawn under Shared with you', async ({
  mount,
  page,
}) => {
  await stubLibrary(page, changedLibrary({ [DECK.appendix]: { parentId: DECK.onboarding } }));
  await mount(<DecksPage />, at('/decks'));
  await toggleOf(page, 'Onboarding: week one').click();

  const mine = page.getByTestId('shared-with-me').locator(`tr[data-deck-id="${DECK.appendix}"]`);
  await expect(mine.getByRole('cell')).toHaveCount(7);
  await expect(mine.getByRole('cell').nth(1)).toHaveText('You');
  await expect(mine.getByRole('cell').nth(2).getByTestId('deck-sharing')).toHaveText(
    '1 team and 3 people',
  );
  await expect(mine.getByRole('cell').nth(3)).toHaveText('8');
  await expect(mine).toHaveAttribute('draggable', 'true');
  await expect(
    page.getByTestId('decks-table').locator(`tr[data-deck-id="${DECK.appendix}"]`),
  ).toHaveCount(0);
});

test('a parent shared with me shows its decks inside it', async ({ mount, page }) => {
  await stubLibrary(
    page,
    changedLibrary({ [DECK.checklist]: { parentId: DECK.onboarding, pinned: false } }),
  );
  await mount(<DecksPage />, at('/decks'));
  const shared = page.getByTestId('shared-with-me');
  await expect(shared.locator('tr[data-deck-id]')).toHaveCount(1);

  await toggleOf(page, 'Onboarding: week one').click();

  await expect(shared.getByTestId('family-count')).toHaveText('1 inside');
  expect(await idsIn(page, 'shared')).toEqual([DECK.onboarding, DECK.checklist]);
});

test('pinned decks come first, own and shared together', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));

  await expect(page.getByTestId('decks-section')).toHaveText(['▸Pinned2', '▸Everything else2']);
  expect(await idsIn(page, 'pinned')).toEqual([DECK.shipSmaller, DECK.checklist]);
  expect(await idsIn(page, 'rest')).toEqual([DECK.review, DECK.board]);
  const pinnedShared = page.locator(`[data-section="pinned"] tr[data-deck-id="${DECK.checklist}"]`);
  await expect(pinnedShared.getByTestId('shared-owner')).toHaveText('Alex Chen');
  await expect(pinnedShared.getByTestId('shared-access')).toHaveText('Can view');
  await expect(pinnedShared.getByRole('cell')).toHaveCount(6);
  await expect(pinnedShared.getByTestId('row-menu-toggle')).toBeVisible();
});

test('a section closes and opens', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));
  const pinned = page.getByRole('button', { name: 'Pinned 2' });

  await pinned.click();
  await expect(pinned).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, DECK.shipSmaller)).toHaveCount(0);
  await expect(rowOf(page, DECK.review)).toHaveCount(1);

  await pinned.click();
  await expect(rowOf(page, DECK.shipSmaller)).toHaveCount(1);
});

test('a pinned deck inside says where it is, and stays in its family', async ({ mount, page }) => {
  await stubLibrary(page, changedLibrary({ [DECK.appendix]: { pinned: true } }));
  await mount(<DecksPage />, at('/decks'));

  const alone = page.locator(`[data-section="pinned"] tr[data-deck-id="${DECK.appendix}"]`);
  await expect(alone).toContainText('in Q4 platform review');
  await expect(alone).not.toContainText('Backup numbers');

  await toggleOf(page, 'Q4 platform review').click();
  await expect(rowOf(page, DECK.appendix)).toHaveCount(2);
});

test('an open folder shows only its own pins and decks, shared ones too', async ({
  mount,
  page,
}) => {
  await stubLibrary(page, changedLibrary({ [DECK.board]: { pinned: true } }));
  await mount(<DecksPage />, at(`/decks?folder=${FOLDER.leadership}`));

  await expect(page.getByTestId('decks-section')).toHaveText(['▸Pinned1', '▸Leadership1']);
  expect(await idsIn(page, 'pinned')).toEqual([DECK.board]);
  expect(await idsIn(page, 'rest')).toEqual([DECK.review]);
  await expect(rowOf(page, DECK.shipSmaller)).toHaveCount(0);
  await expect(page.getByTestId('shared-with-me')).toHaveCount(0);
});

test('the folder in the address is the one shown, and choosing one changes the address', async ({
  mount,
  page,
}) => {
  await stubLibrary(page);
  await mount(
    <LocationProbe>
      <DecksPage />
    </LocationProbe>,
    at(`/decks?folder=${FOLDER.onboarding}`),
  );
  await expect(rowOf(page, DECK.onboarding)).toHaveCount(1);
  await expect(page.locator('tr[data-deck-id]')).toHaveCount(1);

  await page.getByTestId('decks-search').fill('q4');
  await callProp(page, { name: 'FolderRail' }, 'onPlace', 'none');

  await expect(page.getByTestId('location')).toHaveText('/decks?folder=none');
  await expect(page.getByTestId('decks-search')).toHaveValue('');
  await expect(rowOf(page, DECK.shipSmaller)).toHaveCount(1);
  await expect(rowOf(page, DECK.review)).toHaveCount(0);
  await expect(page.getByTestId('shared-with-me')).toHaveCount(0);

  await callProp(page, { name: 'FolderRail' }, 'onPlace', 'all');
  await expect(page.getByTestId('location')).toHaveText(/^\/decks$/);
  await expect(rowOf(page, DECK.review)).toHaveCount(1);
});

test('an unknown folder in the address shows every deck', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks?folder=fld_Nobody000000'));

  await expect(page.getByTestId('decks-section')).toHaveText(['▸Pinned2', '▸Everything else2']);
  await expect(rowOf(page, DECK.onboarding)).toHaveCount(1);
});

test('an empty folder says so', async ({ mount, page }) => {
  const view = {
    ...decksLibrary,
    folders: [...decksLibrary.folders, { id: 'fld_Empty0000000', name: 'Customer talks' }],
  };
  await stubLibrary(page, view);
  await mount(<DecksPage />, at('/decks?folder=fld_Empty0000000'));

  await expect(page.getByTestId('folder-empty')).toHaveText(
    'Nothing in this folder yet. Drag a deck here, or use ⋯ on a deck.',
  );
  await expect(page.locator('table')).toHaveCount(0);
});

test('a search opens the family whose inside deck matches, and clearing brings back what was open', async ({
  mount,
  page,
}) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));
  await expect(rowOf(page, DECK.review)).toHaveCount(1);

  await page.getByTestId('decks-search').fill('  APPENDIX ');

  await expect(toggleOf(page, 'Q4 platform review')).toHaveAttribute('aria-expanded', 'true');
  expect(await idsIn(page, 'rest')).toEqual([DECK.review, DECK.appendix]);
  await expect(page.getByTestId('decks-section')).toHaveCount(0);
  await expect(rowOf(page, DECK.review).getByTestId('deck-folder')).toHaveText('Leadership');
  await expect(rowOf(page, DECK.appendix).getByTestId('deck-folder')).toHaveCount(0);
  await expect(page.getByTestId('decks-count')).toHaveText('1');

  await toggleOf(page, 'Q4 platform review').click();
  await expect(rowOf(page, DECK.appendix)).toHaveCount(0);

  await page.getByTestId('decks-search').fill('');
  await expect(toggleOf(page, 'Q4 platform review')).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(page, DECK.review).getByTestId('deck-folder')).toHaveCount(0);
});

test('a row with a hidden parent is top level and says so', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));

  const board = rowOf(page, DECK.board);
  await expect(board.getByTestId('deck-hidden-parent')).toHaveText(
    'Inside a deck that is no longer shared with you',
  );
  await expect(board).toHaveAttribute('draggable', 'true');
  await expect(board).not.toHaveAttribute('data-deck-drop');
});

test('rows say what can be dragged and dropped on, and their links cannot be dragged', async ({
  mount,
  page,
}) => {
  await stubLibrary(page, changedLibrary({ [DECK.checklist]: { access: 'write' } }));
  await mount(<DecksPage />, at('/decks'));
  await toggleOf(page, 'Q4 platform review').click();

  await expect(rowOf(page, DECK.review)).toHaveAttribute('data-deck-drop');
  await expect(rowOf(page, DECK.checklist)).toHaveAttribute('data-deck-drop');
  await expect(rowOf(page, DECK.onboarding)).not.toHaveAttribute('data-deck-drop');
  await expect(rowOf(page, DECK.appendix)).not.toHaveAttribute('data-deck-drop');
  const links = page.locator('tr[data-deck-id] a');
  await expect(links).toHaveCount(14);
  await expect(page.locator('tr[data-deck-id] a[draggable="false"]')).toHaveCount(14);
});

test('?template= is taken out of the address and ?folder= stays', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(
    <LocationProbe>
      <DecksPage />
    </LocationProbe>,
    at(`/decks?template=tpl_Mine00000001&folder=${FOLDER.leadership}`),
  );

  await expect(page.getByTestId('location')).toHaveText(`/decks?folder=${FOLDER.leadership}`);
  await expect(rowOf(page, DECK.review)).toHaveCount(1);
});

test('a family with 30 decks inside fits 360 px, with long names', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const [, parent, child] = decksLibrary.decks;
  const long =
    'Quarterlyplatformreliabilityandcapacityreview and the plan for the next four quarters, twice over';
  const children = Array.from({ length: 30 }, (_, i) => ({
    ...child!,
    id: `Child${i}`,
    title: i === 0 ? long : `Session ${i}`,
  }));
  const folderName = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone1234';
  await stubLibrary(page, {
    ...decksLibrary,
    folders: [{ id: FOLDER.leadership, name: folderName }],
    decks: [{ ...parent!, title: long }, ...children],
    sharedWithMe: decksLibrary.sharedWithMe.map((row) =>
      row.id === DECK.checklist ? { ...row, title: long } : row,
    ),
  });
  await mount(<DecksPage />, at('/decks'));
  await toggleOf(page, long).click();
  await expect(page.locator('tr[data-deck-id^="Child"]')).toHaveCount(30);
  await page.evaluate(() => document.fonts.ready);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(360);
  for (const table of [page.getByTestId('decks-table')]) {
    expect(
      await table.evaluate((el) => el.scrollWidth - el.parentElement!.clientWidth),
    ).toBeLessThanOrEqual(0);
  }

  await page.getByTestId('decks-search').fill('quarterly');
  await expect(page.getByTestId('deck-folder')).toHaveText([folderName]);
  expect(await width()).toBeLessThanOrEqual(360);
});

// Through the app, so the page has the margins and the greatest width it has there. My deck is inside a parent shared
// with me, which is the widest row there is: indented, in the table with a column more.
for (const width of [360, 768, 900, 1088, 1151, 1152, 1280]) {
  test(`every button is in view and on one line at ${width} px`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await stubLibrary(
      page,
      changedLibrary({
        [DECK.appendix]: { parentId: DECK.onboarding, updatedLabel: '11 days ago' },
      }),
    );
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/decks/*/cover': { json: deckCover },
    });
    await mount(<AppRoutes />, at('/decks'));
    await toggleOf(page, 'Q4 platform review').click();
    await toggleOf(page, 'Onboarding: week one').click();
    const actions = page.locator('tr[data-deck-id] .card-actions > div');
    await expect(actions).toHaveCount(7);
    await page.evaluate(() => document.fonts.ready);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const tables = page.locator('table');
    await expect(tables).toHaveCount(2);
    expect(
      await tables.evaluateAll((all) =>
        all.map((table) => table.parentElement!.scrollWidth - table.parentElement!.clientWidth),
      ),
    ).toEqual([0, 0]);
    // How far apart the middles of each row's star, ⋯ and Present are, and how far right they reach.
    const rows = await actions.evaluateAll((all) =>
      all.map((row) => {
        const boxes = [...row.children].map((child) =>
          (child.querySelector('button') ?? child).getBoundingClientRect(),
        );
        const middles = boxes.map((box) => box.top + box.height / 2);
        return {
          apart: Math.round(Math.max(...middles) - Math.min(...middles)),
          right: Math.max(...boxes.map((box) => box.right)),
        };
      }),
    );
    expect(rows.map((row) => row.apart)).toEqual(Array(7).fill(0));
    expect(Math.max(...rows.map((row) => row.right))).toBeLessThanOrEqual(width);
  });
}

test('the "inside" pill is beside the subtitle where there is room', async ({ mount, page }) => {
  await stubLibrary(page);
  await mount(<DecksPage />, at('/decks'));

  const row = rowOf(page, DECK.review);
  const middle = async (box: Promise<{ y: number; height: number } | null>) => {
    const { y, height } = (await box)!;
    return y + height / 2;
  };
  const subtitle = row.locator('small').boundingBox();
  const pill = row.getByTestId('family-count').boundingBox();
  expect(Math.abs((await middle(subtitle)) - (await middle(pill)))).toBeLessThan(4);
});

for (const [width, words] of [
  [1280, 'Nothing in this folder yet. Drag a deck here, or use ⋯ on a deck.'],
  [1151, 'Nothing here yet. Use ⋯ on a deck to move it here.'],
] as const) {
  test(`an empty folder at ${width} px offers only what works there`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 800 });
    await stubLibrary(page, {
      ...decksLibrary,
      folders: [...decksLibrary.folders, { id: 'fld_Empty0000000', name: 'Customer talks' }],
    });
    await mount(<DecksPage />, at('/decks?folder=fld_Empty0000000'));

    await expect(page.getByTestId('folder-empty')).toHaveText(words);
  });
}

// 44 decks, so that the last row is far below the top of the page.
const many = (() => {
  const [, , child] = decksLibrary.decks;
  const decks = Array.from({ length: 40 }, (_, i) => ({
    ...child!,
    id: `Plain${i}`,
    title: `Session ${i}`,
    parentId: null,
  }));
  return { ...decksLibrary, decks: [...decksLibrary.decks, ...decks] };
})();

for (const width of [1200, 360]) {
  test(`a failed pin deep in a long list says why under its row, at ${width} px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 760 });
    await stubLibrary(page, many);
    await page.route('**/api/decks/*/pin', (route) =>
      route.fulfill({ status: 409, json: { error: 'Pinning failed.' } }),
    );
    await mount(<DecksPage />, at('/decks'));
    const row = rowOf(page, 'Plain39');

    await row.getByTestId('pin-toggle').click();

    const alert = page.getByRole('alert');
    await expect(alert).toHaveText('Pinning failed.');
    await expect(alert).toBeInViewport({ ratio: 1 });
    await expect(page.locator('tr[data-deck-id="Plain39"] + tr').getByRole('alert')).toHaveCount(1);
  });
}

test('a failure whose row is gone is still shown on screen, until dismissed', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 760 });
  const library = await stubLibrary(page, many);
  await page.route('**/api/decks/*/pin', (route) => {
    library.view = { ...many, decks: many.decks.filter((deck) => deck.id !== 'Plain39') };
    return route.fulfill({ status: 404, json: { error: 'Deck not found' } });
  });
  await mount(<DecksPage />, at('/decks'));

  await rowOf(page, 'Plain39').getByTestId('pin-toggle').click();

  await expect(rowOf(page, 'Plain39')).toHaveCount(0);
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText('Deck not found');
  await expect(alert).toBeInViewport({ ratio: 1 });

  await page.getByRole('button', { name: 'Dismiss the error' }).click();
  await expect(alert).toHaveCount(0);
});

test('an answer from a server without grouping is drawn as a plain list', async ({
  mount,
  page,
}) => {
  const newer = [
    'folders',
    'parentId',
    'folderId',
    'pinned',
    'updatedAt',
    'hiddenParentId',
    'canTakeOut',
  ];
  const older = <T extends object>(row: T) =>
    Object.fromEntries(Object.entries(row).filter(([field]) => !newer.includes(field))) as T;
  const rest = older(decksLibrary);
  await stubLibrary(page, {
    ...rest,
    decks: decksLibrary.decks.map(older),
    sharedWithMe: decksLibrary.sharedWithMe.map(older),
  } as typeof decksLibrary);
  await mount(<DecksPage />, at('/decks'));

  await expect(page.locator('tr[data-deck-id]')).toHaveCount(
    decksLibrary.decks.length + decksLibrary.sharedWithMe.length,
  );
  await expect(page.getByTestId('family-toggle')).toHaveCount(0);
  await expect(page.getByTestId('decks-section')).toHaveCount(0);
  await expect(page.getByTestId('deck-hidden-parent')).toHaveCount(0);
  await expect(page.getByTestId('pin-toggle').first()).toHaveAttribute('aria-pressed', 'false');
});

for (const [name, width, height] of [
  ['laptop', 1200, 760],
  ['phone', 360, 1800],
] as const) {
  test(`screenshot: decks library grouped, on a ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    await stubLibrary(page);
    await stubApi(page, { '/api/decks/*/cover': { json: deckCover } });
    await mount(<DecksPage />, at('/decks'));
    await toggleOf(page, 'Q4 platform review').click();
    await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
    if (name === 'phone') {
      await expect(page.locator('[data-testid="deck-cover"][data-state="loaded"]')).toHaveCount(7);
    }
    await page.evaluate(() => document.fonts.ready);
    await expect(page).toHaveScreenshot(`decks-library-grouped-${name}.png`, { fullPage: true });
  });
}
