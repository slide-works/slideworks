import type { Locator, Page } from 'playwright/test';
import { test, expect } from '@playwright/experimental-ct-react';
import type { LooksView } from './api/types';
import { AppRoutes } from './AppRoutes';
import { PICKER_TEST_IDS } from './playbooks/pages/picker/testIds';
import { PAGES_TEST_IDS } from './playbooks/pages/testIds';
import { LocationProbe } from './test-support/LocationProbe';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from './test-support/fixtures/lookViewOf';
import { pages } from './test-support/fixtures/pages';
import { adminTranslations } from './test-support/fixtures/adminTranslations';
import { playbookEditor, playbooks } from './test-support/fixtures/playbooks';
import {
  adminUsers,
  decksLibrary,
  deckPage,
  flatLibrary,
  me,
  profile,
} from './test-support/fixtures/screens';
import { templateEditor, templates } from './test-support/fixtures/templates';
import { stubApi } from './test-support/stubApi';
import { stubPagesApi } from './test-support/stubPagesApi';
import { stubPlaybooksApi } from './test-support/stubPlaybooksApi';
import { stubTemplatesApi } from './test-support/stubTemplatesApi';

// No signed-in page may be wider than a phone, whatever the names in it: an admin's top bar, long titles without a
// place to break and long email addresses.
const LONG = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone';
const TITLE = `${LONG} and the plan for the next four quarters`;
const EMAIL = 'maximiliane.vanderbergen-oyelaran@platform-engineering.example-organisation.test';
const admin = { ...me, name: LONG, email: EMAIL, isAdmin: true, pendingRequests: 12 };

const [deck] = flatLibrary.decks;
const [shared] = flatLibrary.sharedWithMe;
const library = {
  ...flatLibrary,
  decks: [{ ...deck, title: TITLE, subtitle: LONG }, ...flatLibrary.decks.slice(1)],
  sharedWithMe: [{ ...shared, title: TITLE, ownerName: LONG, through: LONG }],
};
const renamed = <T extends { name: string; shortName: string }>(row: T): T => ({
  ...row,
  name: TITLE,
  shortName: 'quarterly-platform-reliability-review',
});
const people = {
  ...adminUsers,
  users: adminUsers.users.map((user) => ({ ...user, name: LONG, email: EMAIL })),
};
const looks: LooksView = {
  templates: TEMPLATES.map((t) => ({ ...looksTemplateOf(t), label: TITLE })),
  palettes: PALETTES.map(looksPaletteOf),
};
const zones = [{ id: 'Europe/London', label: `(UTC+00:00) ${LONG} ${LONG}` }];

async function open(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  path: string,
  width: number,
  long = true,
) {
  await page.setViewportSize({ width, height: 740 });
  await stubApi(page, {
    '/api/me': { json: admin },
    '/api/decks': { json: library },
    [`/api/decks/${deckPage.id}`]: { json: { ...deckPage, title: TITLE } },
    '/api/looks': { json: looks },
    '/api/admin/translations': { json: adminTranslations },
    '/api/decks/trash': {
      json: {
        decks: [
          { id: 'RestoreDeck01', title: TITLE, deletedLabel: 'Deleted 2 min ago', decksInside: [] },
        ],
      },
    },
    '/api/admin/users': { json: people },
    '/api/me/profile': {
      json: {
        ...profile,
        identity: { ...profile.identity, name: LONG, email: EMAIL },
        account: { ...profile.account, timeZones: zones },
        agents: profile.agents.map((agent) => ({ ...agent, clientName: LONG })),
      },
    },
  });
  if (!long) {
    await stubApi(page, {
      '/api/decks': { json: flatLibrary },
      '/api/admin/users': { json: adminUsers },
    });
    await stubTemplatesApi(page);
    await stubPlaybooksApi(page);
    await stubPagesApi(page);
  } else await stubLongNames(page);
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: path } },
  );
}

async function stubLongNames(page: Page) {
  await stubTemplatesApi(page, {
    list: {
      json: {
        ...templates,
        mine: templates.mine.map(renamed),
        shared: templates.shared.map((row) => ({ ...renamed(row), owner: LONG })),
      },
    },
    get: { json: { ...templateEditor, name: TITLE } },
  });
  await stubPlaybooksApi(page, {
    list: {
      json: {
        ...playbooks,
        mine: playbooks.mine.map((row) => ({ ...renamed(row), purpose: LONG })),
        sharedWithMe: playbooks.sharedWithMe.map((row) => ({ ...renamed(row), owner: LONG })),
      },
    },
    get: {
      json: {
        ...playbookEditor,
        canEdit: true,
        isOwner: true,
        name: TITLE,
        parts: playbookEditor.parts.map((part) =>
          part.kind === 'page' ? { ...part, name: TITLE } : part,
        ),
      },
    },
  });
  await stubPagesApi(page, {
    list: {
      json: { ...pages, pages: pages.pages.map((row) => ({ ...renamed(row), purpose: LONG })) },
    },
  });
}

// The document is never wider than the screen, so nothing can be reached only by dragging the page sideways.
const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

// A table measured in the fallback font is narrower or wider than the one people see.
const fontsLoaded = (page: Page) => page.evaluate(async () => void (await document.fonts.ready));

async function inside(locator: Locator, width: number) {
  const box = await locator.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
}

const ROUTES = [
  { path: '/decks', ready: '[data-testid="deck-row"]' },
  { path: `/decks/${deckPage.id}`, ready: '[data-testid="look-panel"]' },
  { path: '/templates', ready: 'table[aria-label="Templates"]' },
  { path: `/templates/${templateEditor.id}/edit`, ready: '[role="tab"]' },
  { path: '/playbooks', ready: 'table[aria-label="Playbooks"]' },
  { path: '/playbooks/pages', ready: 'table[aria-label="Pages"]' },
  { path: `/playbooks/${playbookEditor.id}`, ready: 'li.panel' },
  { path: '/admin/users', ready: '[data-testid="admin-user-row"]' },
  { path: '/profile', ready: '[data-testid="profile-time-zone"]' },
  { path: '/admin/translations', ready: 'table' },
  {
    path: '/admin/translations?tab=try',
    ready: '[data-testid="admin-translations-try-tab"]',
  },
  { path: '/decks/trash', ready: '[data-testid="deleted-deck-row"]' },
];

for (const { path, ready } of ROUTES) {
  for (const width of [360, 320]) {
    test(`${path} fits a ${width} px screen`, async ({ mount, page }) => {
      await open(mount, page, path, width);
      await expect(page.locator(ready).first()).toBeVisible();

      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      await inside(page.getByTestId('user-menu-button'), width);
    });
  }
}

for (const width of [360, 320]) {
  test(`the top bar fits a ${width} px screen at 200% text`, async ({ mount, page }) => {
    await open(mount, page, '/decks', width);
    const home = page.getByRole('banner').getByRole('link', { name: 'SlideWorks' });
    const name = home.getByText('SlideWorks');
    await expect(name).toBeInViewport();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fontsLoaded(page);

    await inside(page.getByTestId('user-menu-button'), width);
    expect(await page.getByRole('banner').evaluate((bar) => bar.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    // The mark alone, never a cut name: the name is there for screen readers only.
    await expect(home.locator('img')).toBeInViewport();
    await expect(name).toHaveCSS('width', '1px');
    await expect(home).toHaveAccessibleName('SlideWorks');
  });
}

test('the library tabs and the filter chips wrap on a 360 px screen at 200% text', async ({
  mount,
  page,
}) => {
  await open(mount, page, '/playbooks/pages', 360);
  await expect(page.locator('table[aria-label="Pages"]')).toBeVisible();
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await fontsLoaded(page);

  await inside(page.getByRole('navigation', { name: 'Playbooks' }).getByRole('link').last(), 360);
  await inside(page.getByRole('group', { name: 'Show' }).getByRole('button').last(), 360);
});

const LISTS = [
  { path: '/decks', row: '[data-testid="deck-row"]', link: '[data-testid="deck-title"]' },
  { path: '/templates', row: 'tr[data-template-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks', row: 'tr[data-playbook-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/playbooks/pages', row: 'tr[data-page-id]', link: 'a[aria-label^="Edit "]' },
  { path: '/admin/users', row: '[data-testid="admin-user-row"]', link: 'button' },
];

for (const { path, row, link } of LISTS) {
  test(`${path} keeps each row's actions on a 360 px screen`, async ({ mount, page }) => {
    await open(mount, page, path, 360);
    const action = page.locator(row).first().locator(link).first();

    await inside(action, 360);
  });

  // Wider than a phone the table stays a table, and nothing in it is cut off.
  for (const width of [800, 1024, 1280]) {
    test(`${path} shows the whole table at ${width} px`, async ({ mount, page }) => {
      await open(mount, page, path, width, false);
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

for (const width of [360, 320]) {
  test(`the Present menu opens inside a ${width} px screen`, async ({ mount, page }) => {
    await open(mount, page, `/decks/${deckPage.id}`, width);
    await page.getByTestId('present-menu').click();

    await inside(page.getByRole('menu', { name: 'More ways to present' }), width);
  });

  test(`the page picker and its Add button fit a ${width} px screen`, async ({ mount, page }) => {
    await open(mount, page, `/playbooks/${playbookEditor.id}`, width);
    await page.getByRole('button', { name: /add a page/i }).click();
    const picker = page.getByTestId(PAGES_TEST_IDS.picker);

    await expect(picker).toBeVisible();
    expect(
      await picker.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
    ).toBeLessThanOrEqual(0);
    await inside(page.getByTestId(PICKER_TEST_IDS.add), width);
  });
}

test('the phone menu holds the sections and the account, and closes on navigation', async ({
  mount,
  page,
}) => {
  await open(mount, page, '/decks', 360);
  const button = page.getByRole('button', { name: 'Menu, 12 pending requests' });
  const panel = page.getByTestId('user-menu-panel');
  await expect(page.getByTestId('shell-section')).toHaveText('Decks');
  await expect(page.getByRole('navigation')).toHaveCount(0);

  await button.click();
  await expect(panel.getByRole('link', { name: 'Decks' })).toBeFocused();
  await expect(panel.getByRole('link', { name: 'Decks' })).toHaveAttribute('aria-current', 'page');
  await inside(panel, 360);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();

  await button.click();
  await panel.getByRole('link', { name: 'Templates' }).click();
  await expect(page.getByTestId('location')).toHaveText('/templates');
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.getByTestId('shell-section')).toHaveText('Templates');

  await button.click();
  await expect(panel.getByRole('link', { name: 'Profile' })).toBeVisible();
  await expect(panel.getByRole('link', { name: /^Admin/ })).toHaveAttribute('href', '/admin/users');
  await expect(panel.getByTestId('user-menu-signout')).toBeVisible();
});

test('the wide top bar marks the section a page is in', async ({ mount, page }) => {
  await open(mount, page, `/decks/${deckPage.id}`, 1280);
  const nav = page.getByRole('banner');

  await expect(nav.getByRole('link', { name: 'Decks' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Templates' })).not.toHaveAttribute('aria-current');
});

test('/playbooks keeps the missing warning at 800 px, where Parts is hidden', async ({
  mount,
  page,
}) => {
  await open(mount, page, '/playbooks', 800, false);

  await expect(page.getByTestId('playbook-row-missing-narrow').first()).toBeVisible();
  await expect(page.getByTestId('playbook-row-missing').first()).toBeHidden();
});

for (const path of ['/playbooks', '/decks']) {
  test(`${path} tables line up and do not scroll sideways at 768 px`, async ({ mount, page }) => {
    await open(mount, page, path, 768, false);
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

test('a hidden column label is held by its column heading', async ({ mount, page }) => {
  await open(mount, page, '/playbooks', 1024, false);
  const table = page.locator('table');
  await expect(table).toBeVisible();

  // The label is positioned absolutely: its own heading has to hold it, or it sits outside the scroll box.
  const holder = await table
    .locator('thead .sr-only')
    .evaluate((label: HTMLElement) => label.offsetParent?.tagName);

  expect(holder).toBe('TH');
});

test('turning the phone with the menu open closes it and keeps focus', async ({ mount, page }) => {
  await open(mount, page, '/decks', 360);
  await page.getByTestId('user-menu-button').click();
  await expect(page.getByTestId('user-menu-panel')).toBeVisible();

  await page.setViewportSize({ width: 900, height: 400 });

  await expect(page.getByTestId('user-menu-panel')).toHaveCount(0);
  await expect(page.getByTestId('user-menu-button')).toBeFocused();
});

test('a preview marks Playbooks on a wide screen too', async ({ mount, page }) => {
  await open(mount, page, '/previews/abc', 1280);

  await expect(page.getByRole('banner').getByRole('link', { name: 'Playbooks' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('the consent page has no section and no divider on a phone', async ({ mount, page }) => {
  await open(mount, page, '/oauth/consent', 360);

  await expect(page.getByTestId('user-menu-button')).toBeVisible();
  await expect(page.getByTestId('shell-section')).toHaveCount(0);
});

test('a phone writes out which template tabs have checks left', async ({ mount, page }) => {
  await open(mount, page, `/templates/${templateEditor.id}/edit`, 360);
  const words = page.getByTestId('template-editor-tab-words');

  await expect(words.first()).toHaveText(/: (failed|to do)\./);
  await expect(words.first()).toBeVisible();
});

test('the template editor marks the tabs whose checks are not passed', async ({ mount, page }) => {
  await open(mount, page, `/templates/${templateEditor.id}/edit`, 1280);

  for (const tab of ['basics', 'fonts', 'logo-art', 'palette', 'layouts']) {
    const states = templateEditor.checklist
      .filter((row) => row.tab === tab)
      .map((row) => row.state);
    const worst = states.includes('fail') ? 'fail' : states.includes('todo') ? 'todo' : 'pass';
    await expect(
      page.locator(`#template-editor-tab-${tab}`).getByTestId('template-editor-tab-dot'),
    ).toHaveAttribute('data-state', worst);
  }
});

test('the wide top bar shows the logo, and the user menu says who is signed in', async ({
  mount,
  page,
}) => {
  await open(mount, page, '/decks', 1280, false);
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'SlideWorks' }).locator('img'),
  ).toBeVisible();

  await page.getByTestId('user-menu-button').click();

  await expect(page.getByTestId('user-menu-header-avatar')).toBeVisible();
  await expect(page.getByTestId('user-menu-profile')).toBeFocused();
  await expect(page.getByTestId('user-menu-profile')).toHaveCSS('text-align', 'left');
});

test('a long deck title takes two lines at most', async ({ mount, page }) => {
  await open(mount, page, '/decks', 1280);
  const title = page.getByTestId('deck-title').first();
  await expect(title).toBeVisible();

  const lines = await title.evaluate(
    (element) => element.clientHeight / parseFloat(getComputedStyle(element).lineHeight),
  );

  expect(Math.round(lines)).toBeLessThanOrEqual(2);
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

for (const width of [360, 320]) {
  for (const text of [100, 200]) {
    test(`/decks grouped, with a family open, fits ${width} px at ${text}% text`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 740 });
      await stubApi(page, { '/api/me': { json: admin }, '/api/decks': { json: grouped } });
      await mount(<AppRoutes />, { hooksConfig: { route: '/decks' } });
      await page.addStyleTag({ content: `html { font-size: ${text}% }` });
      await fontsLoaded(page);

      await page.getByTestId('family-toggle').click();
      await expect(page.locator('tr[data-deck-id]')).toHaveCount(7);
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);
      // No title is squeezed away by the toggle and the picture beside it.
      const titles = await page
        .getByTestId('deck-title')
        .evaluateAll((all) => all.map((title) => title.getBoundingClientRect().width));
      expect(titles).toHaveLength(7);
      expect(Math.min(...titles)).toBeGreaterThan(100);
      await page.getByTestId('decks-search').fill('quarterly');
      await expect(page.getByTestId('deck-folder').first()).toBeVisible();
      expect(await pageWidth(page)).toBeLessThanOrEqual(width);

      await page.getByTestId('row-menu-toggle').first().click();
      await inside(page.getByTestId('row-menu'), width);
    });
  }
}
