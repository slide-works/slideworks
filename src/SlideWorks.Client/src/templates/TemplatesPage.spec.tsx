import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { looks } from '../test-support/fixtures/screens';
import { templates, templateSharing } from '../test-support/fixtures/templates';
import { LocationProbe } from '../test-support/LocationProbe';
import { stubApi } from '../test-support/stubApi';
import { stubTemplatesApi } from '../test-support/stubTemplatesApi';
import { TemplatesPage } from './TemplatesPage';
import { TEMPLATES_TEST_IDS } from './testIds';

const route = { hooksConfig: { route: '/templates' } };
const [mine, draft] = templates.mine;
const emptyMine = { ...templates, mine: [] };
const page_ = () => (
  <LocationProbe>
    <TemplatesPage />
  </LocationProbe>
);

const openMore = (page: Page, name: string) =>
  page.getByRole('button', { name: `More actions for ${name}` }).click();

const rowsOf = (page: Page, group: string) =>
  page.getByRole('rowgroup', { name: group }).getByTestId(TEMPLATES_TEST_IDS.row);

const zip = { name: 'kit.zip', mimeType: 'application/zip', buffer: Buffer.from('PK-zip-bytes') };

test('lists mine, shared and built-in', async ({ mount, page }) => {
  const requests = await stubTemplatesApi(page);
  await mount(page_(), route);

  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
  await expect(rowsOf(page, 'Yours').getByTestId(TEMPLATES_TEST_IDS.rowName)).toHaveText(
    templates.mine.map((row) => row.name),
  );
  const yours = rowsOf(page, 'Yours').first();
  await expect(yours).toContainText('northwind-kickoff');
  await expect(yours).toContainText('Northwind Sans / Northwind Text');
  await expect(yours).toContainText('Northwind · locked');
  await expect(yours).toContainText('4 people');
  await expect(yours).toContainText('Published · v2');
  await expect(yours.getByRole('link', { name: 'Edit Northwind kickoff' })).toHaveAttribute(
    'href',
    `/templates/${mine.id}/edit`,
  );
  await expect(rowsOf(page, 'Yours').nth(1)).toContainText('Draft');
  await expect(rowsOf(page, 'Yours').nth(1)).toContainText('any');

  const shared = rowsOf(page, 'Shared with you');
  await expect(shared.getByTestId(TEMPLATES_TEST_IDS.rowName)).toHaveText(['Harbour talks']);
  await expect(shared).toContainText('by Mira Okafor');
  await expect(shared.getByRole('link', { name: 'View Harbour talks' })).toHaveAttribute(
    'href',
    `/t/${templates.shared[0].id}`,
  );

  const builtIn = rowsOf(page, 'Built-in');
  await expect(builtIn.getByTestId(TEMPLATES_TEST_IDS.rowName)).toHaveText(['Workshop']);
  await expect(builtIn).toContainText('Built-in');
  await expect(page.getByTestId('templates-empty')).toHaveCount(0);
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.error)).toHaveCount(0);
  // The rows' pictures read their own templates; the list itself is read once.
  expect(requests.filter((r) => r.call !== 'get' && r.call !== 'publicPage')).toEqual([
    { call: 'list', id: null, body: null },
  ]);
});

test('shows the empty state', async ({ mount, page }) => {
  await stubTemplatesApi(page, { list: { json: emptyMine } });
  await mount(page_(), route);

  const empty = page.getByTestId('templates-empty');
  await expect(empty).toContainText('No templates of your own yet');
  await expect(empty).toContainText('Make one to give your decks your fonts, logo and colours.');
  await empty.getByRole('button', { name: 'New template' }).click();
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.newDialog)).toBeVisible();
  await expect(page.getByRole('rowgroup', { name: 'Yours' })).toHaveCount(0);
  await expect(rowsOf(page, 'Built-in')).toHaveCount(1);
});

for (const [state, list] of [
  ['loading', 'hold'],
  ['empty', { json: emptyMine }],
  ['failed', { status: 500, json: {} }],
] as const) {
  test(`says what a template is when the list is ${state}`, async ({ mount, page }) => {
    if (list === 'hold') await page.route(/\/api\/templates/, () => {});
    else await stubTemplatesApi(page, { list });
    await mount(page_(), route);
    await expect(
      page.getByText(
        'A template is the look of a deck and the layouts it can use. Choose one in a playbook, or when you make a new deck.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'playbook', exact: true })).toHaveAttribute(
      'href',
      '/playbooks',
    );
    await expect(page.getByRole('link', { name: 'new deck' })).toHaveAttribute('href', '/decks');
  });
}

test('only your own rows offer Share', async ({ mount, page }) => {
  await stubTemplatesApi(page);
  await mount(page_(), route);
  await expect(rowsOf(page, 'Yours').getByTestId(TEMPLATES_TEST_IDS.rowShare)).toHaveCount(
    templates.mine.length,
  );
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.rowShare)).toHaveCount(templates.mine.length);
});

test("Share saves, updates the row's sharing and gives focus back", async ({ mount, page }) => {
  const shared = { ...templates, mine: [mine, { ...draft, sharing: 'link' as const }] };
  const requests = await stubTemplatesApi(page, {
    list: [{ json: templates }, { json: shared }],
    sharing: { json: { ...templateSharing, level: 'private', viewers: [] } },
    setSharing: { json: { ...templateSharing, level: 'link', viewers: [] } },
  });
  await mount(page_(), route);

  const pill = rowsOf(page, 'Yours').nth(1).getByTestId(TEMPLATES_TEST_IDS.rowSharing);
  await expect(pill).toHaveText('Private');
  const button = page.getByRole('button', { name: `Share ${draft.name}` });
  await button.click();
  const dialog = page.getByTestId(TEMPLATES_TEST_IDS.shareDialog);
  await expect(dialog.getByRole('heading')).toHaveText(`Share "${draft.name}"`);
  await dialog.getByRole('radio', { name: /Anyone with the link/ }).check();
  await dialog.getByTestId('template-share-done').click();

  await expect(dialog).toHaveCount(0);
  await expect(pill).toHaveText('Link');
  await expect(button).toBeFocused();
  expect(requests.filter((r) => r.call === 'setSharing')).toEqual([
    { call: 'setSharing', id: draft.id, body: { level: 'link' } },
  ]);
});

test('shows a message when the list fails and retries', async ({ mount, page }) => {
  await stubTemplatesApi(page, {
    list: [
      { status: 500, json: { error: 'Something went wrong. Try again.' } },
      { json: templates },
    ],
  });
  await mount(page_(), route);

  const error = page.getByTestId(TEMPLATES_TEST_IDS.error);
  await expect(error).toHaveText('Something went wrong. Try again.');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.row)).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.row)).toHaveCount(4);
  await expect(error).toHaveCount(0);
});

test('shows a message when the list fails', async ({ mount, page }) => {
  await stubTemplatesApi(page, {
    list: { status: 500, json: { error: 'Something went wrong. Try again.' } },
  });
  await mount(page_(), route);

  const error = page.getByTestId(TEMPLATES_TEST_IDS.error);
  await expect(error).toHaveText('Something went wrong. Try again.');
  await expect(error).toHaveAttribute('role', 'alert');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.row)).toHaveCount(0);
});

test('shows a message when the server cannot be reached', async ({ mount, page }) => {
  await stubTemplatesApi(page, { list: 'network-down' });
  await mount(page_(), route);

  await expect(page.getByTestId(TEMPLATES_TEST_IDS.error)).toHaveText("Can't reach SlideWorks.");
});

test('archive asks first and reports a failure', async ({ mount, page }) => {
  const requests = await stubTemplatesApi(page, {
    archive: [
      { status: 404, json: { error: 'No template.', message: 'That template is gone.' } },
      { status: 204 },
    ],
  });
  await mount(page_(), route);

  await openMore(page, mine.name);
  await page.getByRole('menuitem', { name: `Archive ${mine.name}` }).click();
  const dialog = page.getByRole('dialog', { name: `Archive "${mine.name}"?` });
  await expect(dialog).toContainText('3 decks keep this look. Nobody can pick it for a new deck.');
  expect(requests.filter((r) => r.call === 'archive')).toEqual([]);

  // Nothing is deleted, so a white button with red text, not the solid danger one.
  await expect(dialog.getByRole('button', { name: 'Archive' })).toHaveCSS(
    'color',
    'rgb(192, 54, 44)',
  );
  await expect(dialog.getByRole('button', { name: 'Archive' })).not.toHaveClass(/\bbtn-danger\b/);
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('That template is gone.');
  await expect(dialog).toBeVisible();
  expect(requests.filter((r) => r.call === 'archive')).toEqual([
    { call: 'archive', id: mine.id, body: null },
  ]);

  await dialog.getByRole('button', { name: 'Archive' }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests.filter((r) => r.call === 'list')).toHaveLength(2);
});

test('archive says so itself when the server gave no sentence', async ({ mount, page }) => {
  await stubTemplatesApi(page, { archive: { status: 500, json: {} } });
  await mount(page_(), route);

  await openMore(page, draft.name);
  await page.getByRole('menuitem', { name: `Archive ${draft.name}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Archive' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(`Could not archive ${draft.name}. Try again.`);
});

test('archive returns focus to the row', async ({ mount, page }) => {
  const archivedList = {
    ...templates,
    mine: [{ ...mine, status: 'archived' as const }, draft],
  };
  await stubTemplatesApi(page, { list: [{ json: templates }, { json: archivedList }] });
  await mount(page_(), route);

  const button = page.getByRole('button', { name: `More actions for ${draft.name}` });
  const archive = page.getByRole('menuitem', { name: `Archive ${draft.name}` });
  await button.click();
  await archive.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button).toBeFocused();

  await button.click();
  await archive.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(button).toBeFocused();

  // An archived template keeps its menu, for Download, but no longer offers Archive.
  const kept = page.getByRole('button', { name: `More actions for ${mine.name}` });
  await kept.click();
  await page.getByRole('menuitem', { name: `Archive ${mine.name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rowsOf(page, 'Yours').first()).toContainText('Archived');
  await expect(kept).toBeFocused();
  await kept.click();
  await expect(page.getByRole('menuitem')).toHaveText(['Download']);
});

test('archive focuses the heading when the row is gone', async ({ mount, page }) => {
  await stubTemplatesApi(page, {
    list: [{ json: templates }, { json: { ...templates, mine: [draft] } }],
  });
  await mount(page_(), route);

  await openMore(page, mine.name);
  await page.getByRole('menuitem', { name: `Archive ${mine.name}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeFocused();
});

test('uploads a bundle and opens the editor', async ({ mount, page }) => {
  await stubTemplatesApi(page);
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  const seen: { type: string | undefined; size: number }[] = [];
  await page.route('**/api/templates/import', async (route) => {
    const request = route.request();
    seen.push({
      type: request.headers()['content-type'],
      size: request.postDataBuffer()?.length ?? 0,
    });
    await held;
    await route.fulfill({ status: 201, json: { id: 'tpl_imported0001' } });
  });
  await mount(page_(), route);

  await page.getByLabel('Template bundle').setInputFiles(zip);
  const button = page.getByRole('button', { name: 'Uploading…' });
  await expect(button).toBeDisabled();
  release();
  await expect(page.getByTestId('location')).toHaveText('/templates/tpl_imported0001/edit');
  expect(seen).toEqual([{ type: 'application/zip', size: zip.buffer.length }]);
});

test("shows the server's refusal for a bad bundle", async ({ mount, page }) => {
  await stubTemplatesApi(page);
  const answers = [
    {
      status: 400,
      json: { error: 'template_json_missing', message: 'The bundle has no template.json.' },
    },
    { status: 500, json: {} },
  ];
  await page.route('**/api/templates/import', (route) => route.fulfill(answers.shift() ?? {}));
  await mount(page_(), route);

  const upload = page.getByRole('button', { name: 'Upload a bundle…' });
  await page.getByLabel('Template bundle').setInputFiles(zip);
  await expect(page.getByRole('alert').filter({ hasText: 'template.json' })).toHaveText(
    'The bundle has no template.json.',
  );
  await expect(upload).toBeFocused();
  await expect(page.getByTestId('location')).toHaveText('/templates');

  await page.getByLabel('Template bundle').setInputFiles(zip);
  await expect(page.getByRole('alert').filter({ hasText: 'bundle' })).toHaveText(
    'Could not read that bundle.',
  );
  await expect(upload).toBeFocused();
});

test('shows a sentence when the session ended or the account is pending during an upload', async ({
  mount,
  page,
}) => {
  await stubTemplatesApi(page);
  const answers = [
    { status: 401, json: { error: 'Unauthorized' } },
    { status: 403, json: { error: 'pending_approval' } },
  ];
  await page.route('**/api/templates/import', (route) => route.fulfill(answers.shift() ?? {}));
  await mount(page_(), route);

  const alert = page.getByRole('alert').filter({ hasText: /\w/ });
  await page.getByLabel('Template bundle').setInputFiles(zip);
  await expect(alert).toHaveText('Your session has ended. Sign in again, then upload the bundle.');
  await expect(page.getByTestId('location')).toHaveText('/templates');

  await page.getByLabel('Template bundle').setInputFiles(zip);
  await expect(alert).toHaveText('Your request is waiting for an admin to approve it.');
  await expect(page.getByRole('button', { name: 'Upload a bundle…' })).toBeFocused();
});

test('offers the download of a draft-only template too', async ({ mount, page }) => {
  await stubTemplatesApi(page);
  await mount(page_(), route);

  await openMore(page, draft.name);
  const link = page.getByRole('menuitem', { name: `Download ${draft.name} as a bundle` });
  await expect(link).toHaveAttribute('href', `/api/templates/${draft.id}/bundle`);
});

test('downloads a template of mine as a bundle', async ({ mount, page }) => {
  await stubTemplatesApi(page);
  await mount(page_(), route);

  await openMore(page, mine.name);
  const link = page.getByRole('menuitem', { name: `Download ${mine.name} as a bundle` });
  await expect(link).toHaveJSProperty('tagName', 'A');
  await expect(link).toHaveAttribute('href', `/api/templates/${mine.id}/bundle`);
  await expect(link).toHaveAttribute('download', '');
});

test('the row menu downloads and closes, by pointer, Enter and Space', async ({ mount, page }) => {
  await stubTemplatesApi(page);
  await page.route('**/bundle', (route) =>
    route.fulfill({
      body: 'PK',
      headers: { 'content-disposition': 'attachment; filename="kit.zip"' },
    }),
  );
  await mount(page_(), route);
  const more = page.getByRole('button', { name: `More actions for ${mine.name}` });
  const link = page.getByRole('menuitem', { name: `Download ${mine.name} as a bundle` });

  for (const press of [
    () => link.click(),
    () => page.keyboard.press('Enter'),
    () => page.keyboard.press('Space'),
  ]) {
    await more.click();
    await expect(link).toBeFocused();
    const download = page.waitForEvent('download');
    await press();
    await download;
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(more).toBeFocused();
  }
});

// Every name, font and palette at its longest: the table stays inside its panel, and rows stay short.
for (const width of [768, 1024, 1100, 1440]) {
  test(`long names do not overflow the table at ${width}px`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 800 });
    const long = 'Agentic Engineering Workshops for Platform and Product Teams · Dark';
    const row = {
      ...mine,
      name: long,
      shortName: 'agentic-engineering-workshops-for-platform-and-product-teams-dark',
      type: 'Northwind Sans Stemless Condensed / Northwind Sans Text Extended',
      palette: long,
      paletteLocked: true,
      draftWaiting: true,
    };
    await stubTemplatesApi(page, { list: { json: { ...templates, mine: [row] } } });
    await mount(page_(), route);

    const table = page.getByRole('table', { name: 'Templates' });
    await expect(table).toBeVisible();
    expect(
      await table.evaluate((element) => element.scrollWidth - element.parentElement!.clientWidth),
    ).toBeLessThanOrEqual(0);
    const yours = rowsOf(page, 'Yours');
    expect((await yours.boundingBox())!.height).toBeLessThan(110);
    const actions = [
      yours.getByRole('link', { name: `Edit ${long}` }),
      yours.getByRole('button', { name: `Share ${long}` }),
      yours.getByRole('button', { name: `More actions for ${long}` }),
    ];
    const boxes = await Promise.all(actions.map(async (action) => (await action.boundingBox())!));
    expect(new Set(boxes.map((box) => Math.round(box.y + box.height / 2))).size).toBe(1);
    expect(boxes[2].x + boxes[2].width).toBeLessThanOrEqual(width);
    // What is cut short is still there to read.
    await expect(yours.getByTitle(row.type)).toContainText(row.type);
    await expect(yours.getByTitle(`${long} · locked`)).toHaveText(`${long} · locked`);
    await expect(yours.getByTitle(row.shortName)).toHaveText(row.shortName);
  });
}

test('screenshot: templates page', async ({ mount, page }) => {
  // The built-in rows draw their pictures from the looks, under the name the list gives them.
  await stubApi(page, {
    '/api/looks': {
      json: {
        ...looks,
        templates: [{ ...looks.templates[0], ref: templates.builtIn[0].id, lockedPalette: null }],
      },
    },
  });
  await stubTemplatesApi(page);
  await mount(page_(), route);
  await expect(rowsOf(page, 'Built-in')).toHaveCount(1);
  await expect(page).toHaveScreenshot('templates-page.png');
});
