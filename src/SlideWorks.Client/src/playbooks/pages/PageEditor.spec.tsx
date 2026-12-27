import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { settle } from '../../test-support/gate';
import { GoTo } from '../../test-support/GoTo';
import { HistoryButtons } from '../../test-support/HistoryButtons';
import { LocationProbe } from '../../test-support/LocationProbe';
import { pageEditor } from '../../test-support/fixtures/pages';
import { me } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { stubPageFilesApi } from '../../test-support/stubPageFilesApi';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PageEditorHarness } from './editor/testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS } from './editor/testIds';
import { PAGE_FILES_TEST_IDS } from './files/testIds';
import { PAGE_SHARE_TEST_IDS } from './sharing/testIds';
import type { PageEditorView } from './types';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const theirs: PageEditorView = {
  ...pageEditor,
  canEdit: false,
  isOwner: false,
  through: null,
  owner: 'Mira Okafor',
};
const at = (view: PageEditorView) => ({ hooksConfig: { route: `/playbooks/pages/${view.id}` } });

test.describe('PageEditor', () => {
  test('new page saves and opens its editor', async ({ mount, page }) => {
    const requests = await stubPagesApi(page);
    await mount(<PageEditorHarness />, { hooksConfig: { route: '/playbooks/pages/new' } });
    const save = page.getByRole('button', { name: 'Save' });
    // Save stays clickable on an empty form; it says what is missing and sends nothing.
    await save.click();
    await expect(page.getByText('Fill this in to save.')).toHaveCount(4);
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
    expect(requests.filter((request) => request.call === 'create')).toHaveLength(0);
    await expect(page.getByTestId(PAGE_SHARE_TEST_IDS.open)).toHaveCount(0);

    await page.getByLabel('Name', { exact: true }).fill('Sprint data');
    // The short name follows the name until it is edited.
    await expect(page.getByLabel('Short name')).toHaveValue('sprint-data');
    await page.getByLabel('What it is for').fill('Read the sprint');
    await page.getByLabel('Text', { exact: true }).fill('## Sprint\n- Use **sprint**.');
    await expect(page.getByText('Fill this in to save.')).toHaveCount(0);
    await save.click();

    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${pageEditor.id}`);
    const create = requests.filter((request) => request.call === 'create');
    expect(create).toHaveLength(1);
    expect(create[0].body).toEqual({
      name: 'Sprint data',
      shortName: 'sprint-data',
      purpose: 'Read the sprint',
      text: '## Sprint\n- Use **sprint**.',
    });
  });

  test('stale save shows the conflict card', async ({ mount, page }) => {
    const message = 'This page changed after you opened it.';
    const fresh = { ...own, revision: own.revision + 1, lastEdit: '1 min ago, Claude via MCP' };
    const requests = await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: [
        { status: 409, json: { error: 'revision_stale', message } },
        { status: 200, json: fresh },
      ],
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const card = page.getByRole('alert', { name: 'Changed while you were editing' });
    await expect(card).toContainText(message);
    // The form keeps what the person typed.
    await expect(page.getByLabel('What it is for')).toHaveValue('Mine');

    await card.getByRole('button', { name: 'Save mine over it' }).click();
    await expect(card).toHaveCount(0);
    const saves = requests.filter((request) => request.call === 'save');
    expect(saves.map((request) => (request.body as { revision: number }).revision)).toEqual([
      own.revision,
      fresh.revision,
    ]);
  });

  test('stale save can load their version', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, purpose: 'Theirs' };
    await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: { status: 409, json: { error: 'revision_stale', message: 'Changed.' } },
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: 'Load their version' }).click();
    await expect(page.getByLabel('What it is for')).toHaveValue('Theirs');
  });

  test("someone else's public page is read only with Duplicate", async ({ mount, page }) => {
    const copy = { ...own, id: 'pg_Copy00000002' };
    const requests = await stubPagesApi(page, {
      get: { json: theirs },
      duplicate: { status: 201, json: copy },
    });
    await mount(<PageEditorHarness />, at(theirs));
    await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute('readonly', '');
    await expect(page.getByLabel('Text', { exact: true })).toHaveAttribute('readonly', '');
    await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
    await expect(page.getByTestId(PAGE_SHARE_TEST_IDS.pill)).toHaveText('Public');
    await expect(page.getByTestId(PAGE_SHARE_TEST_IDS.open)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
    const banner = page.getByTestId(PAGE_EDITOR_TEST_IDS.readOnlyBanner);
    await expect(banner).toContainText('Mira Okafor made this page public.');

    await banner.getByRole('button', { name: 'Duplicate' }).click();
    await expect(page.getByTestId('location')).toHaveText(`/playbooks/pages/${copy.id}`);
    expect(requests.filter((request) => request.call === 'duplicate')).toHaveLength(1);
  });

  test("text over 50,000 shows the server's sentence under the counter", async ({
    mount,
    page,
  }) => {
    const message = 'The text is 50,001 characters. The limit is 50,000.';
    const requests = await stubPagesApi(page, {
      get: { json: own },
      save: { status: 400, json: { error: 'text_invalid', field: 'text', message } },
    });
    await mount(<PageEditorHarness />, at(own));
    const save = page.getByRole('button', { name: 'Save', exact: true });
    const text = page.getByLabel('Text', { exact: true });
    await text.fill('a'.repeat(50_000));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveText('50,000 / 50,000');
    await text.fill('a'.repeat(50_001));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveText('50,001 / 50,000');
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.counter)).toHaveClass(/text-bad/);
    await expect(save).toBeEnabled();
    await save.click();

    const under = page
      .getByTestId(PAGE_EDITOR_TEST_IDS.counter)
      .locator('xpath=following-sibling::*[1]');
    await expect(under).toHaveText(message);
    expect(requests.filter((request) => request.call === 'save')).toHaveLength(1);
  });

  test('screenshot: page editor', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.aboutCard)).toBeVisible();
    await expect(page).toHaveScreenshot('page-editor.png');
  });
});

test('a new page has a title and a way back', async ({ mount, page }) => {
  await stubPagesApi(page);
  await mount(<PageEditorHarness />, { hooksConfig: { route: '/playbooks/pages/new' } });
  await expect(page.getByRole('heading', { name: 'New page' })).toBeVisible();
  await expect(page.getByRole('link', { name: '← Pages' })).toBeVisible();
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
const inApp = { hooksConfig: { route: '/playbooks/pages' } };

async function open(page: Page, id: string) {
  await page.getByTestId('goto-path').fill(`/playbooks/pages/${id}`);
  await page.getByTestId('goto').click();
  await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.form)).toBeVisible();
}

async function stubApp(page: Page, responses: Parameters<typeof stubPagesApi>[1] = {}) {
  await stubApi(page, { '/api/me': { json: me } });
  return stubPagesApi(page, { get: { json: own }, ...responses });
}

const location = (page: Page) => page.getByTestId('location');
const question = (page: Page) => page.getByRole('dialog', { name: 'Leave without saving?' });
const backLink = (page: Page) => page.getByRole('link', { name: '← Pages' });
const section = (page: Page) => page.getByRole('link', { name: 'Templates', exact: true });

test.describe('PageEditor leaving', () => {
  const ways = [
    { name: 'the back link', go: backLink },
    { name: 'a top-bar section', go: section },
    { name: 'Back', go: (page: Page) => page.getByTestId('history-back') },
  ];

  test('PageEditor_WhenLeavingWithUnsavedText_ShouldAsk', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, own.id);
    const purpose = page.getByLabel('What it is for');
    await purpose.fill('Half a sentence');

    for (const way of ways) {
      await way.go(page).click();
      await expect(question(page), way.name).toHaveAccessibleDescription(
        "Your changes to this page aren't saved.",
      );
      await expect(location(page)).toHaveText(`/playbooks/pages/${own.id}`);
      await page.getByTestId('leave-stay').click();
      await expect(question(page)).toBeHidden();
    }
    await expect(purpose).toHaveValue('Half a sentence');
    await page.getByTestId('history-back').click();
    await page.getByTestId('leave-go').click();
    await expect(location(page)).toHaveText('/playbooks/pages');
  });

  test('PageEditor_AfterASave_ShouldLetYouLeaveWithoutAsking', async ({ mount, page }) => {
    await stubApp(page, {
      save: { json: { ...own, purpose: 'Saved words', revision: own.revision + 1 } },
    });
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Saved words');
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.save).click();
    await expect(page.getByText(/^Saved · edited/)).toBeVisible();

    await backLink(page).click();
    await expect(location(page)).toHaveText('/playbooks/pages');
    await expect(question(page)).toHaveCount(0);
  });

  test('NewPage_WhenNothingIsTyped_ShouldLetYouLeave', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, 'new');

    await backLink(page).click();

    await expect(location(page)).toHaveText('/playbooks/pages');
    await expect(question(page)).toHaveCount(0);
  });

  test('NewPage_WhenItCameWithPrefilledText_ShouldAsk', async ({ mount, page }) => {
    await stubPagesApi(page);
    const prefill = { name: 'Release notes', shortName: 'notes', purpose: '', text: 'Write it.' };
    await mount(<PageEditorHarness state={{ prefill }} />, {
      hooksConfig: { route: '/arrive' },
    });
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.name)).toHaveValue(prefill.name);

    await backLink(page).click();

    await expect(question(page)).toBeVisible();
  });

  test('PageEditor_WhenAFileIsChanged_ShouldAsk', async ({ mount, page }) => {
    await stubApp(page);
    await stubPageFilesApi(page, { uploads: [{ held: new Promise<void>(() => {}) }] });
    await mount(app, inApp);
    await open(page, own.id);

    await page.getByRole('button', { name: `Remove ${own.files[0].name}`, exact: true }).click();
    await backLink(page).click();
    await expect(question(page)).toBeVisible();
    await page.getByTestId('leave-stay').click();
    await page.getByRole('button', { name: `Undo ${own.files[0].name}`, exact: true }).click();

    // A picked file that is still uploading counts too.
    await page
      .getByTestId(PAGE_FILES_TEST_IDS.input)
      .setInputFiles({ name: 'services.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b') });
    await section(page).click();
    await expect(question(page)).toBeVisible();
    await expect(location(page)).toHaveText(`/playbooks/pages/${own.id}`);
  });

  test('PageEditor_WhenANewOneIsCreated_ShouldOpenItWithoutAsking', async ({ mount, page }) => {
    await stubApp(page, { create: { status: 201, json: own } });
    await mount(app, inApp);
    await open(page, 'new');
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await page.getByLabel('What it is for').fill(own.purpose);
    await page.getByLabel('Text', { exact: true }).fill(own.text);
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.save).click();

    await expect(location(page)).toHaveText(`/playbooks/pages/${own.id}`);
    await expect(question(page)).toHaveCount(0);
    await backLink(page).click();
    await expect(location(page)).toHaveText('/playbooks/pages');
  });

  test('PageEditor_WhenTextWasTypedDuringTheCreate_ShouldStillGuardIt', async ({ mount, page }) => {
    await stubApp(page);
    // The create is answered, and the saved page read, only when the test says.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let arrive = () => {};
    const loading = new Promise<void>((resolve) => (arrive = resolve));
    await page.route(/\/api\/pages(\/[^/]+)?$/, async (request) => {
      const method = request.request().method();
      if (method === 'POST') {
        await held;
        return request.fulfill({ status: 201, json: own });
      }
      if (request.request().url().endsWith(own.id)) await loading;
      return request.fallback();
    });
    await mount(app, inApp);
    await open(page, 'new');
    const purpose = page.getByLabel('What it is for');
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await purpose.fill(own.purpose);
    await page.getByLabel('Text', { exact: true }).fill(own.text);
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.save).click();
    await purpose.fill('Typed while it was being created');
    answer();
    await expect(location(page)).toHaveText(`/playbooks/pages/${own.id}`);

    // Asked about while the saved page is still on its way, and again once it is there.
    await section(page).click();
    await expect(question(page)).toBeVisible();
    await page.getByTestId('leave-stay').click();
    await expect(location(page)).toHaveText(`/playbooks/pages/${own.id}`);
    arrive();
    await expect(purpose).toHaveValue('Typed while it was being created');
    await backLink(page).click();
    await expect(question(page)).toBeVisible();
  });

  test('PageEditor_WhenStayingInsteadOfDuplicating_ShouldMakeNoCopy', async ({ mount, page }) => {
    const copy = { ...own, id: 'pg_copy' };
    const requests = await stubApp(page, {
      duplicate: [
        { status: 500, json: { error: 'failed', message: 'Not copied.' } },
        { status: 201, json: copy },
      ],
    });
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Half a sentence');
    const duplicate = async () => {
      await page.getByTestId(PAGE_EDITOR_TEST_IDS.more).click();
      await page.getByTestId(PAGE_EDITOR_TEST_IDS.duplicateItem).click();
    };
    const made = () => requests.filter((request) => request.call === 'duplicate').length;

    await duplicate();
    await page.getByTestId('leave-stay').click();
    await expect(question(page)).toBeHidden();
    expect(made()).toBe(0);

    // A copy that fails leaves the person here, so the next move asks again.
    await duplicate();
    await page.getByTestId('leave-go').click();
    await expect(page.getByRole('alert')).toHaveText('Not copied.');
    await backLink(page).click();
    await page.getByTestId('leave-stay').click();

    await duplicate();
    await page.getByTestId('leave-go').click();
    await expect(location(page)).toHaveText(`/playbooks/pages/${copy.id}`);
    await expect(question(page)).toHaveCount(0);
    expect(made()).toBe(2);
  });

  const duplicates = [
    {
      name: 'PageEditor_WhenLeftWhileDuplicating_ShouldNotOpenTheCopy',
      view: own,
      duplicate: async (page: Page) => {
        await page.getByTestId(PAGE_EDITOR_TEST_IDS.more).click();
        await page.getByTestId(PAGE_EDITOR_TEST_IDS.duplicateItem).click();
      },
    },
    {
      name: 'PageEditor_WhenLeftWhileDuplicatingSomeoneElses_ShouldNotOpenTheCopy',
      view: theirs,
      duplicate: (page: Page) => page.getByTestId(PAGE_EDITOR_TEST_IDS.duplicateToMine).click(),
    },
  ];
  for (const { name, view, duplicate } of duplicates) {
    test(name, async ({ mount, page }) => {
      await stubApp(page, { get: { json: view } });
      let arrive = () => {};
      const held = new Promise<void>((resolve) => (arrive = resolve));
      let asked = false;
      await page.route(/\/api\/pages\/[^/]+\/duplicate$/, async (request) => {
        asked = true;
        await held;
        await request.fulfill({ status: 201, json: { ...own, id: 'pg_copy' } });
      });
      await mount(app, inApp);
      await open(page, view.id);
      await duplicate(page);
      await expect.poll(() => asked).toBe(true);
      await backLink(page).click();
      await expect(location(page)).toHaveText('/playbooks/pages');

      const answered = page.waitForResponse(/\/api\/pages\/[^/]+\/duplicate$/);
      arrive();
      await answered;
      await settle(page);
      await expect(location(page)).toHaveText('/playbooks/pages');
    });
  }

  test('PageEditor_WhenDeleted_ShouldLeaveWithoutAsking', async ({ mount, page }) => {
    await stubApp(page);
    await mount(app, inApp);
    await open(page, own.id);
    await page.getByLabel('What it is for').fill('Not wanted any more');
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.more).click();
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.deleteItem).click();
    await page.getByTestId('page-visibility-confirm').click();

    await expect(location(page)).toHaveText('/playbooks/pages');
    await expect(question(page)).toHaveCount(0);
  });
});

test.describe('PageEditor leaving during a create', () => {
  test('PageEditor_WhenLeftWhileTheCreateIsOut_ShouldNotMoveThePerson', async ({ mount, page }) => {
    await stubApp(page);
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let made = 0;
    await page.route(/\/api\/pages$/, async (request) => {
      if (request.request().method() !== 'POST') return request.fallback();
      made += 1;
      await held;
      await request.fulfill({ status: 201, json: own });
    });
    await mount(app, inApp);
    await page.getByTestId('goto-path').fill('/playbooks/pages/new');
    await page.getByTestId('goto').click();
    await page.getByLabel('Name', { exact: true }).fill(own.name);
    await page.getByLabel('Text', { exact: true }).fill(own.text);
    await page.getByLabel('What it is for').fill(own.purpose);
    await page.getByTestId(PAGE_EDITOR_TEST_IDS.save).click();
    await expect.poll(() => made).toBe(1);

    await page.getByRole('link', { name: '← Pages' }).click();
    await page.getByTestId('leave-go').click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages');

    const ended = page.waitForResponse((response) => response.request().method() === 'POST');
    answer();
    await (await ended).finished();
    // Time for a move to happen, had one been coming.
    await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages');
  });
});
