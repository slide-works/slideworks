import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { settle } from '../../test-support/gate';
import { GoTo } from '../../test-support/GoTo';
import { HistoryButtons } from '../../test-support/HistoryButtons';
import { LocationProbe } from '../../test-support/LocationProbe';
import { stubApi } from '../../test-support/stubApi';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { itemSharing, me } from '../../test-support/fixtures/screens';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import { stubTeamsApi } from '../../test-support/stubTeamsApi';
import { PLAYBOOK_SHARE_TEST_IDS } from '../sharing/testIds';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView, PlaybookPartView } from '../types';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import { PlaybookEditorHarness } from './testing/PlaybookEditorHarness';

const own: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  isOwner: true,
  source: 'yours',
  through: null,
  shared: { people: 0, teams: 0 },
  owner: null,
  visibility: 'private',
};
const route = { hooksConfig: { route: `/playbooks/${own.id}` } };

const [first, second] = playbookEditor.parts;
const hidden: PlaybookPartView = {
  kind: 'page',
  pageId: 'pg_Hidden000001',
  shortName: null,
  name: null,
  owner: 'Sam Rivera',
  visibility: null,
  revision: null,
  length: null,
  missing: { why: 'notShared', since: null },
  files: null,
  filesChanged: null,
  purpose: null,
};
// Someone else's, shared with the reader through a team.
const theirs: PlaybookEditorView = {
  ...playbookEditor,
  visibility: 'named',
  source: 'shared',
  through: 'Payments platform',
  shared: null,
  parts: [first, hidden, second],
};

const sharingResult = (level: 'private' | 'public', everyone: 'read' | 'write') => ({
  status: 200,
  json: {
    applied: true,
    othersLosing: 0,
    playbooksMadePrivate: [],
    sharing: { ...itemSharing, level, everyone },
  },
});

test.describe('PlaybookEditor sharing', () => {
  test('shows the sharing the server answers, not the one asked for', async ({ mount, page }) => {
    await stubTeamsApi(page);
    await stubPlaybooksApi(page, {
      get: { status: 200, json: own },
      putSharing: sharingResult('public', 'write'),
    });
    await mount(<PlaybookEditorHarness />, route);
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.save).click();

    await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.sharingPill)).toHaveText(
      'Public · everyone can edit',
    );
    await expect(page.getByTestId('playbook-about-card')).toContainText('Public');
  });

  test('a save that was running when the share finished does not bring the old sharing back', async ({
    mount,
    page,
  }) => {
    await stubTeamsApi(page);
    await stubPlaybooksApi(page, {
      get: { status: 200, json: own },
      putSharing: sharingResult('public', 'read'),
    });
    let releaseSave: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    // Registered after the stub, so it answers the save first: the same view, still private, once released.
    await page.route(new RegExp(`/api/playbooks/${own.id}$`), async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      await held;
      return route.fulfill({ status: 200, json: { ...own, revision: own.revision + 1 } });
    });
    await mount(<PlaybookEditorHarness />, route);
    const pill = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.sharingPill);
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Share' }).click();
    await page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.save).click();
    await expect(pill).toHaveText('Public');

    releaseSave();
    await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
    await expect(pill).toHaveText('Public');
    await expect(page.getByTestId('playbook-about-card')).toContainText('Public');
  });
});

const READERS = [
  {
    who: 'the owner',
    view: own,
    pill: 'Private',
    access: null,
    share: true,
    edits: true,
    banner: null,
  },
  {
    who: 'someone on the list with Can edit',
    view: { ...theirs, canEdit: true },
    pill: 'Through Payments platform',
    access: 'Can edit',
    share: false,
    edits: true,
    banner: null,
  },
  {
    who: 'someone on the list with Can view',
    view: theirs,
    pill: 'Through Payments platform',
    access: 'Can view',
    share: false,
    edits: false,
    banner:
      'Sam Rivera shared this playbook with you. You can run it from your agent. To change it, make your own copy.',
  },
  {
    who: 'anyone, when everyone can edit',
    view: {
      ...theirs,
      visibility: 'public',
      source: 'public',
      through: null,
      canEdit: true,
      everyoneCanEdit: true,
    } satisfies PlaybookEditorView,
    pill: 'Public',
    access: 'Can edit',
    share: false,
    edits: true,
    banner:
      'Sam Rivera owns this playbook and lets everyone edit it. What you save is used the next time anyone runs it.',
  },
  {
    who: 'anyone, when it is view only',
    view: {
      ...theirs,
      visibility: 'public',
      source: 'public',
      through: null,
    } satisfies PlaybookEditorView,
    pill: 'Public',
    access: 'Can view',
    share: false,
    edits: false,
    banner:
      'Sam Rivera made this public. You can run it from your agent. To change it, make your own copy.',
  },
];

test.describe('PlaybookEditor after Make both public', () => {
  test('shows the saved pages as public and keeps the unsaved draft', async ({ mount, page }) => {
    const mine: PlaybookPartView = { ...first, owner: null, visibility: 'private' };
    await stubTeamsApi(page);
    await stubPlaybooksApi(page, {
      get: { status: 200, json: { ...own, parts: [mine, second] } },
      putSharing: [
        {
          status: 400,
          json: { error: 'private_pages', message: 'It uses 1 private page.' },
        },
        sharingResult('public', 'read'),
      ],
    });
    await mount(<PlaybookEditorHarness />, route);
    const rows = page.getByTestId('playbook-part-meta');
    await expect(rows.nth(0)).toContainText('Private');
    await page.getByLabel('Name', { exact: true }).fill('Not saved yet');
    await page.getByRole('button', { name: `Move ${second.name} up` }).click();

    await page.getByRole('button', { name: 'Share' }).click();
    const dialog = page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.dialog);
    await dialog.getByRole('radio', { name: 'Public', exact: true }).check();
    await page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.save).click();
    await page.getByRole('button', { name: 'Make both public' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText('Yours · Public');
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Not saved yet');
    await expect(page.getByTestId('playbook-part-name')).toHaveText([second.name!, first.name!]);
  });
});

test.describe('PlaybookEditor readers', () => {
  for (const { who, view, pill, access, share, edits, banner } of READERS) {
    test(`shows ${who} what they may do`, async ({ mount, page }) => {
      await stubPlaybooksApi(page, { get: { status: 200, json: view } });
      await mount(<PlaybookEditorHarness />, route);

      await expect(page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.sharingPill)).toHaveText(pill);
      const accessPill = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.accessPill);
      await expect(accessPill).toHaveText(access === null ? [] : [access]);
      await expect(page.getByRole('button', { name: 'Share' })).toHaveCount(share ? 1 : 0);
      await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCount(
        edits ? 1 : 0,
      );
      await expect(page.getByRole('textbox', { name: 'Name', exact: true })).toBeEditable({
        editable: edits,
      });
      const shown = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.readOnlyBanner);
      await expect(shown).toHaveCount(banner === null ? 0 : 1);
      if (banner !== null) {
        await expect(shown).toContainText(banner);
        await expect(
          shown.getByRole('button', { name: 'Duplicate to my playbooks' }),
        ).toBeVisible();
      }
    });
  }

  test('a part the editor cannot open can be moved, has no View and survives a save', async ({
    mount,
    page,
  }) => {
    const editor = { ...theirs, canEdit: true };
    const requests = await stubPlaybooksApi(page, {
      get: { status: 200, json: editor },
      save: { status: 200, json: editor },
    });
    await mount(<PlaybookEditorHarness />, route);

    const part = page.getByTestId('playbook-part').nth(1);
    await expect(part.getByTestId('playbook-part-name')).toHaveText('Missing part');
    await expect(part.getByTestId('playbook-part-missing')).toHaveText(
      "A page you can't open. Runs skip it. Ask Sam Rivera to share it.",
    );
    await expect(part.getByRole('button', { name: /View/ })).toHaveCount(0);
    await expect(part.getByRole('button', { name: 'Remove part 2' })).toBeVisible();
    await expect(part.getByRole('button', { name: 'Move part 2 down' })).toBeVisible();
    await part.getByRole('button', { name: 'Move part 2 up' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect.poll(() => requests.filter((r) => r.call === 'save').length).toBe(1);
    expect(requests.find((r) => r.call === 'save')?.body).toMatchObject({
      parts: [
        { kind: 'page', pageId: hidden.pageId },
        { kind: 'page', pageId: first.pageId },
        { kind: 'page', pageId: second.pageId },
      ],
    });
  });

  test('an editor can remove a part they cannot open', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { get: { status: 200, json: { ...theirs, canEdit: true } } });
    await mount(<PlaybookEditorHarness />, route);
    await expect(page.getByTestId('playbook-part')).toHaveCount(3);
    await page.getByRole('button', { name: 'Remove part 2' }).click();
    await expect(page.getByTestId('playbook-part')).toHaveCount(2);
    await expect(page.getByTestId('playbook-part-missing')).toHaveCount(0);
  });

  test('an editor refused for a private page gets the sentence, not Make both public', async ({
    mount,
    page,
  }) => {
    const message = 'This playbook is public, so it can only use public pages.';
    await stubPlaybooksApi(page, {
      get: { status: 200, json: { ...theirs, visibility: 'public', canEdit: true } },
      save: { status: 400, json: { error: 'public_pages_only', field: null, message } },
    });
    await mount(<PlaybookEditorHarness />, route);
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page.getByRole('alert')).toHaveText(message);
    await expect(page.getByRole('button', { name: 'Make both public' })).toHaveCount(0);
  });

  test('screenshot: editor with a part that is not shared', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { get: { status: 200, json: { ...theirs, canEdit: true } } });
    await mount(<PlaybookEditorHarness />, route);
    await expect(page.getByTestId('playbook-part-missing')).toBeVisible();
    await page.getByText('What the agent reads', { exact: true }).click();
    await expect(page.getByTestId('playbook-joined-text')).toBeVisible();
    await expect(page).toHaveScreenshot('playbook-editor-hidden-part.png', { fullPage: true });
  });
});

test.describe('PlaybookEditor layout', () => {
  test('says there are unsaved changes and keeps them through a resize, the picker and a refused save', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await stubPlaybooksApi(page, {
      get: { status: 200, json: own },
      save: { status: 400, json: { error: 'invalid', message: 'That name is taken.' } },
    });
    await mount(<PlaybookEditorHarness />, route);
    const name = page.getByLabel('Name', { exact: true });
    const shortName = page.getByLabel('Short name', { exact: true });
    await expect(page.getByText(/^Saved · edited/)).toBeVisible();
    // Side by side, with the cards in a column of their own.
    expect((await shortName.boundingBox())!.y).toBe((await name.boundingBox())!.y);
    const about = page.getByTestId('playbook-about-card');
    expect((await about.boundingBox())!.x).toBeGreaterThan((await name.boundingBox())!.x + 400);

    await name.fill('Not saved yet');
    await expect(
      page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.editorHeader).getByText('Unsaved changes'),
    ).toBeVisible();
    await page.getByTestId('playbook-parts-add').or(page.getByText('+ Add a page')).first().click();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 360, height: 700 });
    await expect(name).toHaveValue('Not saved yet');
    expect((await shortName.boundingBox())!.y).toBeGreaterThan((await name.boundingBox())!.y);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0);

    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect(page.getByRole('alert').filter({ hasText: 'That name is taken.' })).toBeVisible();
    await expect(name).toHaveValue('Not saved yet');
    await expect(
      page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.editorHeader).getByText('Unsaved changes'),
    ).toBeVisible();
  });
});

// The open ⋯ menu's sides, against the window's.
async function menuInWindow(page: Page) {
  await page.getByRole('button', { name: 'More' }).click();
  const box = (await page.getByRole('menu').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.keyboard.press('Escape');
}

test.describe('PlaybookEditor on small screens', () => {
  const long = 'Sprint review for the whole payments platform';
  for (const reader of [
    { who: 'an owner', width: 390, view: own },
    { who: 'a viewer', width: 768, view: { ...theirs, canEdit: false, name: 'Sprint review' } },
  ]) {
    test(`keeps the ⋯ menu on screen for ${reader.who} at ${reader.width} px`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width: reader.width, height: 800 });
      await stubPlaybooksApi(page, { get: { json: reader.view } });
      await mount(<PlaybookEditorHarness />, route);
      await menuInWindow(page);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await menuInWindow(page);
    });
  }

  test('fits 360 px at 200% text', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await stubPlaybooksApi(page, { get: { json: { ...own, name: long } } });
    await mount(<PlaybookEditorHarness />, route);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await expect(page.getByTestId('playbook-form')).toBeVisible();
    // The editor only: the harness's location line is not the app's.
    const past = () =>
      page
        .getByTestId('playbook-editor')
        .evaluate((editor) =>
          [editor, ...editor.querySelectorAll('*')]
            .filter((part) => part.getBoundingClientRect().right > 360.5)
            .map((part) => `${part.tagName} ${part.getAttribute('class')}`),
        );
    await expect.poll(past).toEqual([]);
  });

  for (const isNew of [false, true]) {
    test(`stops saying unsaved once ${isNew ? 'a new' : 'a'} playbook is saved`, async ({
      mount,
      page,
    }) => {
      const after = { ...own, purpose: 'First', revision: own.revision + 1 };
      await stubPlaybooksApi(page, {
        get: { json: isNew ? after : own },
        create: { status: 201, json: after },
        save: { json: after },
      });
      await mount(<PlaybookEditorHarness />, {
        hooksConfig: { route: `/playbooks/${isNew ? 'new' : own.id}` },
      });
      if (isNew) await page.getByLabel('Name', { exact: true }).fill(after.name);
      await page.getByLabel('What it is for').fill('First');
      await page.getByRole('button', { name: 'Save', exact: true }).click();

      await expect(page.getByTestId('location')).toHaveText(`/playbooks/${after.id}`);
      await expect(page.getByLabel('What it is for')).toHaveValue('First');
      await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
      await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    });
  }

  for (const isNew of [false, true]) {
    test(`keeps what is typed while ${isNew ? 'a new' : 'a'} playbook is saving`, async ({
      mount,
      page,
    }) => {
      const after = { ...own, purpose: 'First', revision: own.revision + 1 };
      await stubPlaybooksApi(page, { get: { json: isNew ? after : own } });
      let answer = () => {};
      const held = new Promise<void>((resolve) => (answer = resolve));
      await page.route(/\/api\/playbooks(\/[^/]+)?$/, async (request) => {
        if (request.request().method() === 'GET') return request.fallback();
        await held;
        await request.fulfill({ status: isNew ? 201 : 200, json: after });
      });
      await mount(<PlaybookEditorHarness revisit={isNew} />, {
        hooksConfig: { route: `/playbooks/${isNew ? 'new' : own.id}` },
      });
      const purpose = page.getByLabel('What it is for');
      if (isNew) await page.getByLabel('Name', { exact: true }).fill(after.name);
      await purpose.fill('First');
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await purpose.fill('First and second');
      answer();

      await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled();
      await expect(page.getByTestId('location')).toHaveText(`/playbooks/${after.id}`);
      await expect(purpose).toHaveValue('First and second');
      await expect(
        page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.editorHeader).getByText('Unsaved changes'),
      ).toBeVisible();
    });
  }

  test('does not bring text typed during the create back over a later save', async ({
    mount,
    page,
  }) => {
    let stored = { ...own, purpose: 'First', revision: own.revision };
    await stubPlaybooksApi(page);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route(/\/api\/playbooks(\/[^/]+)?$/, async (request) => {
      const method = request.request().method();
      if (method === 'POST') await held;
      if (method === 'PUT') {
        const body = request.request().postDataJSON() as { purpose: string };
        stored = { ...stored, purpose: body.purpose, revision: stored.revision + 1 };
      }
      await request.fulfill({ status: method === 'POST' ? 201 : 200, json: stored });
    });
    await mount(<PlaybookEditorHarness revisit />, { hooksConfig: { route: '/playbooks/new' } });
    const purpose = page.getByLabel('What it is for');
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await purpose.fill('First');
    await save.click();
    await purpose.fill('First and second');
    answer();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/${own.id}`);
    await expect(purpose).toHaveValue('First and second');

    await purpose.fill('Final words');
    await save.click();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
    await page.getByRole('button', { name: 'Leave page' }).click();
    await expect(page.getByText('elsewhere')).toBeVisible();
    await page.getByRole('button', { name: 'Go back' }).click();

    await expect(purpose).toHaveValue('Final words');
  });
});

// The whole app, for its top bar, with history to go back through.
const app = (
  <GoTo>
    <HistoryButtons />
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>
  </GoTo>
);
const inApp = { hooksConfig: { route: '/playbooks' } };

async function open(page: Page, id: string) {
  await page.getByTestId('goto-path').fill(`/playbooks/${id}`);
  await page.getByTestId('goto').click();
  await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.form)).toBeVisible();
}

async function stubApp(page: Page, responses: Parameters<typeof stubPlaybooksApi>[1] = {}) {
  await stubApi(page, { '/api/me': { json: me } });
  return stubPlaybooksApi(page, { get: { json: own }, ...responses });
}

// Holds every save and create until `answer` is called.
async function holdWrites(page: Page, status: number, json: unknown) {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(/\/api\/playbooks(\/[^/]+)?$/, async (request) => {
    if (!['POST', 'PUT'].includes(request.request().method())) return request.fallback();
    await held;
    await request.fulfill({ status, json });
  });
  return () => answer();
}

const location = (page: Page) => page.getByTestId('location');

test.describe('PlaybookEditor leaving', () => {
  const question = (page: Page) => page.getByRole('dialog', { name: 'Leave without saving?' });
  const ways = [
    { name: 'the back link', go: (page: Page) => page.getByRole('link', { name: '← Playbooks' }) },
    {
      name: 'a top-bar section',
      go: (page: Page) => page.getByRole('link', { name: 'Templates', exact: true }),
    },
    { name: 'Back', go: (page: Page) => page.getByTestId('history-back') },
  ];

  test('PlaybookEditor_WhenLeavingWithUnsavedText_ShouldAsk', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Half a sentence');

    for (const way of ways) {
      await way.go(page).click();
      await expect(question(page), way.name).toHaveAccessibleDescription(
        "Your changes to this playbook aren't saved.",
      );
      await expect(location(page)).toHaveText(`/playbooks/${own.id}`);
      await page.getByTestId('leave-stay').click();
      await expect(question(page)).toBeHidden();
    }
    await page.getByTestId('history-back').click();
    await page.getByTestId('leave-go').click();
    await expect(location(page)).toHaveText('/playbooks');
  });

  test('PlaybookEditor_WhenStaying_ShouldKeepTheText', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, own.id);
    const prompt = page.getByTestId(PLAYBOOKS_TEST_IDS.prompt);
    await prompt.fill('Half a prompt');
    const back = page.getByRole('link', { name: '← Playbooks' });
    await back.click();
    await page.getByTestId('leave-stay').click();

    await expect(prompt).toHaveValue('Half a prompt');
    await expect(back).toBeFocused();
    await expect(location(page)).toHaveText(`/playbooks/${own.id}`);
  });

  test('PlaybookEditor_AfterASave_ShouldLetYouLeaveWithoutAsking', async ({ mount, page }) => {
    await stubApp(page, {
      save: { json: { ...own, purpose: 'Saved words', revision: own.revision + 1 } },
    });
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Saved words');
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect(page.getByText(/^Saved · edited/)).toBeVisible();

    await page.getByRole('link', { name: '← Playbooks' }).click();
    await expect(location(page)).toHaveText('/playbooks');
    await expect(question(page)).toHaveCount(0);
  });

  test('PlaybookEditor_WhenANewOneIsCreated_ShouldOpenItWithoutAsking', async ({ mount, page }) => {
    await stubApp(page, { create: { status: 201, json: own } });
    await mount(app, inApp);
    await open(page, 'new');
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await page.getByLabel('What it is for').fill(own.purpose);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();

    await expect(location(page)).toHaveText(`/playbooks/${own.id}`);
    await expect(question(page)).toHaveCount(0);
    await page.getByRole('link', { name: '← Playbooks' }).click();
    await expect(location(page)).toHaveText('/playbooks');
  });

  test('PlaybookEditor_WhenTextWasTypedDuringTheCreate_ShouldStillGuardIt', async ({
    mount,
    page,
  }) => {
    await stubApp(page);
    const answer = await holdWrites(page, 201, own);
    // The saved playbook is read only when the test says, so there is a moment with the typed text and no form.
    let arrive = () => {};
    const loading = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(new RegExp(`/api/playbooks/${own.id}$`), async (request) => {
      if (request.request().method() !== 'GET') return request.fallback();
      await loading;
      await request.fulfill({ json: own });
    });
    await mount(app, inApp);
    await open(page, 'new');
    const purpose = page.getByLabel('What it is for');
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await purpose.fill(own.purpose);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await purpose.fill('Typed while it was being created');
    answer();
    await expect(location(page)).toHaveText(`/playbooks/${own.id}`);

    // Asked about while the saved playbook is still on its way, and again once it is there.
    await page.getByRole('link', { name: 'Templates', exact: true }).click();
    await expect(question(page)).toBeVisible();
    await page.getByTestId('leave-stay').click();
    await expect(location(page)).toHaveText(`/playbooks/${own.id}`);
    arrive();
    await expect(purpose).toHaveValue('Typed while it was being created');
    await page.getByRole('link', { name: '← Playbooks' }).click();
    await expect(question(page)).toBeVisible();
  });

  test('PlaybookEditor_WhenStayingInsteadOfDuplicating_ShouldMakeNoCopy', async ({
    mount,
    page,
  }) => {
    const copy = { ...own, id: 'pb_copy' };
    await stubApp(page);
    let made = 0;
    await page.route(/\/api\/playbooks\/[^/]+\/duplicate$/, (request) => {
      made += 1;
      return made === 1
        ? request.fulfill({ status: 500, json: { error: 'failed', message: 'Not copied.' } })
        : request.fulfill({ status: 201, json: copy });
    });
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Half a sentence');
    const duplicate = async () => {
      await page.getByRole('button', { name: 'More' }).click();
      await page.getByRole('menuitem', { name: 'Duplicate' }).click();
    };

    await duplicate();
    await page.getByTestId('leave-stay').click();
    await expect(question(page)).toBeHidden();
    expect(made).toBe(0);

    // A copy that fails leaves the person here, so the next move asks again.
    await duplicate();
    await page.getByTestId('leave-go').click();
    await expect(page.getByRole('alert')).toHaveText('Not copied.');
    await page.getByRole('link', { name: '← Playbooks' }).click();
    await page.getByTestId('leave-stay').click();

    await duplicate();
    await page.getByTestId('leave-go').click();
    await expect(location(page)).toHaveText(`/playbooks/${copy.id}`);
    await expect(question(page)).toHaveCount(0);
    expect(made).toBe(2);
  });

  const duplicates = [
    {
      name: 'PlaybookEditor_WhenLeftWhileDuplicating_ShouldNotOpenTheCopy',
      view: own,
      duplicate: async (page: Page) => {
        await page.getByRole('button', { name: 'More' }).click();
        await page.getByRole('menuitem', { name: 'Duplicate' }).click();
      },
    },
    {
      name: 'PlaybookEditor_WhenLeftWhileDuplicatingSomeoneElses_ShouldNotOpenTheCopy',
      view: theirs,
      duplicate: (page: Page) => page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.duplicateToMine).click(),
    },
  ];
  for (const { name, view, duplicate } of duplicates) {
    test(name, async ({ mount, page }) => {
      await stubApp(page, { get: { json: view } });
      let arrive = () => {};
      const held = new Promise<void>((resolve) => (arrive = resolve));
      let asked = false;
      await page.route(/\/api\/playbooks\/[^/]+\/duplicate$/, async (request) => {
        asked = true;
        await held;
        await request.fulfill({ status: 201, json: { ...own, id: 'pb_copy' } });
      });
      await mount(app, inApp);
      await open(page, view.id);
      await duplicate(page);
      await expect.poll(() => asked).toBe(true);
      await page.getByRole('link', { name: '← Playbooks' }).click();
      await expect(location(page)).toHaveText('/playbooks');

      const answered = page.waitForResponse(/\/api\/playbooks\/[^/]+\/duplicate$/);
      arrive();
      await answered;
      await settle(page);
      await expect(location(page)).toHaveText('/playbooks');
    });
  }

  test('PlaybookEditor_WhenDeleted_ShouldLeaveWithoutAsking', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Not wanted any more');
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Delete…' }).click();
    await page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.deleteConfirm).click();

    await expect(location(page)).toHaveText('/playbooks');
    await expect(question(page)).toHaveCount(0);
  });

  test('PlaybookEditor_WhenReadOnly_ShouldNeverAsk', async ({ mount, page }) => {
    await stubApp(page, { get: { json: { ...theirs, canEdit: false } } });
    await mount(app, inApp);
    await open(page, theirs.id);
    // Typing does nothing to a read-only box.
    await page.getByLabel('What it is for').press('x');
    await page.getByRole('link', { name: '← Playbooks' }).click();

    await expect(location(page)).toHaveText('/playbooks');
    await expect(question(page)).toHaveCount(0);
  });
});

test.describe('PlaybookEditor leaving during a create', () => {
  test('PlaybookEditor_WhenLeftWhileTheCreateIsOut_ShouldNotMoveThePerson', async ({
    mount,
    page,
  }) => {
    await stubApp(page);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let made = 0;
    await page.route(/\/api\/playbooks$/, async (request) => {
      if (request.request().method() !== 'POST') return request.fallback();
      made += 1;
      await held;
      await request.fulfill({ status: 201, json: own });
    });
    await mount(app, inApp);
    await page.getByTestId('goto-path').fill('/playbooks/new');
    await page.getByTestId('goto').click();
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await page.getByLabel('What it is for', { exact: true }).fill(own.purpose);
    await page.getByTestId(PLAYBOOKS_TEST_IDS.save).click();
    await expect.poll(() => made).toBe(1);

    await page.getByRole('link', { name: '← Playbooks' }).click();
    await page.getByTestId('leave-go').click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks');

    const ended = page.waitForResponse((response) => response.request().method() === 'POST');
    answer();
    await (await ended).finished();
    // Time for a move to happen, had one been coming.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
    await expect(page.getByTestId('location')).toHaveText('/playbooks');
  });
});
