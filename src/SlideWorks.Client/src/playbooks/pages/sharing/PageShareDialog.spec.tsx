import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { ItemSharingResult, ItemSharingView } from '../../../api/types';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { itemSharing } from '../../../test-support/fixtures/screens';
import { gate } from '../../../test-support/gate';
import { stubPageFilesApi } from '../../../test-support/stubPageFilesApi';
import { stubPagesApi, type PageCall, type PageRequest } from '../../../test-support/stubPagesApi';
import { stubTeamsApi } from '../../../test-support/stubTeamsApi';
import { PageEditorHarness } from '../editor/testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS as EDITOR } from '../editor/testIds';
import { PAGE_FILES_TEST_IDS as FILES } from '../files/testIds';
import { PAGES_TEST_IDS } from '../testIds';
import type { PageEditorView } from '../types';
import { PAGE_SHARE_TEST_IDS as IDS } from './testIds';

const publicPage: PageEditorView = { ...pageEditor, through: null };
const privatePage: PageEditorView = { ...publicPage, visibility: 'private' };
const theirs: PageEditorView = {
  ...publicPage,
  owner: 'Mira Okafor',
  isOwner: false,
  source: 'shared',
  visibility: 'named',
  shared: null,
};
const at = { hooksConfig: { route: `/playbooks/pages/${pageEditor.id}` } };

const sharingAt = (patch: Partial<ItemSharingView>): ItemSharingView => ({
  ...itemSharing,
  level: 'private',
  everyone: null,
  people: [],
  teams: [],
  privatePages: [],
  link: pageEditor.url,
  ...patch,
});
const privateSharing = sharingAt({});
const publicSharing = sharingAt({ level: 'public' });
const [payments] = itemSharing.teams;

const result = (patch: Partial<ItemSharingResult>): { json: ItemSharingResult } => ({
  json: {
    applied: false,
    othersLosing: 0,
    playbooksMadePrivate: [],
    sharing: publicSharing,
    ...patch,
  },
});
const review = { id: 'pbk_7Hq2xVm4Tn8K', name: 'Sprint review' };
const asksToLeave = result({ othersLosing: 1, playbooksMadePrivate: [review] });
const wentPrivate = result({ applied: true, othersLosing: 1, sharing: privateSharing });

const bodies = (requests: PageRequest[], call: PageCall) =>
  requests.filter((request) => request.call === call).map((request) => request.body);

const share = (page: Page) => page.getByTestId(IDS.open);
const pill = (page: Page) => page.getByTestId(IDS.pill);
const dialog = (page: Page) => page.getByTestId(IDS.dialog);
const confirm = (page: Page) => page.getByTestId(PAGES_TEST_IDS.visibilityDialog);
const level = (page: Page, name: string) =>
  page.getByTestId(`sharing-level-${name}`).getByRole('radio');
const saveSharing = (page: Page) => dialog(page).getByTestId('sharing-save');
const purpose = (page: Page) => page.getByLabel('What it is for');

// Opens the dialog, picks a level and saves.
async function chooseAndSave(page: Page, name: string) {
  await share(page).click();
  await level(page, name).check();
  await saveSharing(page).click();
}

test.describe("The page's Share dialog", () => {
  // The share list may ask about teams; no test here depends on the answer.
  test.beforeEach(async ({ page }) => {
    await stubTeamsApi(page);
  });

  test('shares with a team, keeping the draft, and focus returns to Share', async ({
    mount,
    page,
  }) => {
    const people = itemSharing.people;
    const requests = await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: sharingAt({ people, teams: [payments] }) },
      putSharing: result({
        applied: true,
        sharing: sharingAt({ level: 'named', people, teams: [{ ...payments, access: 'write' }] }),
      }),
    });
    await mount(<PageEditorHarness />, at);
    await purpose(page).fill('Unsaved edit');
    await expect(pill(page)).toHaveText('Private');
    await share(page).click();
    await expect(level(page, 'private')).toBeChecked();
    await level(page, 'named').check();
    await page.getByLabel(`Access for ${payments.name}`).selectOption('write');
    await saveSharing(page).click();

    await expect(dialog(page)).toHaveCount(0);
    await expect(share(page)).toBeFocused();
    await expect(pill(page)).toHaveText('1 team and 2 people');
    await expect(purpose(page)).toHaveValue('Unsaved edit');
    expect(bodies(requests, 'putSharing')).toEqual([
      {
        level: 'named',
        people: people.map(({ email, access }) => ({ email, access })),
        teams: [{ id: payments.id, access: 'write' }],
      },
    ]);
    // The page is read again for where it is used.
    await expect.poll(() => bodies(requests, 'get').length).toBe(2);
    expect(bodies(requests, 'save')).toHaveLength(0);
  });

  test('has the three levels in the words of the design', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: { ...publicPage, visibility: 'named' } },
      getSharing: { json: sharingAt({ level: 'named', people: itemSharing.people }) },
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await expect(dialog(page).getByRole('heading', { name: 'Share this page' })).toBeVisible();
    await expect(level(page, 'named')).toBeChecked();
    await expect(page.getByTestId('sharing-level-private')).toContainText(
      "Only you, and agents signed in as you. People and teams below can't open it until you switch back.",
    );
    await expect(page.getByTestId('sharing-level-public')).toContainText(
      'Everyone signed in to slideworks.example can find it and use it.',
    );
    await expect(page.getByTestId('sharing-level-named')).toContainText(
      'Only people and teams below',
    );
    await expect(dialog(page).getByTestId('sharing-agents-note')).toHaveText(
      'People with Can edit can use their own agents on this page.',
    );
    await expect(dialog(page).getByTestId('sharing-link')).toHaveText(pageEditor.url);
  });

  test('with nobody listed Private says nothing of people below', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: sharingAt({ people: [], teams: [] }) },
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await expect(page.getByTestId('sharing-level-private')).toContainText('Only you');
    await expect(page.getByTestId('sharing-level-private')).not.toContainText('below');
  });

  test('without a directory it speaks of people only', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: sharingAt({ directory: null, people: itemSharing.people }) },
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await expect(page.getByTestId('sharing-level-private')).toContainText(
      "People below can't open",
    );
    await expect(page.getByTestId('sharing-level-named')).toContainText(
      'They sign in with these emails.',
    );
  });

  test('making it public asks first, names the server and lists the files', async ({
    mount,
    page,
  }) => {
    const requests = await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: privateSharing },
      putSharing: [result({}), result({ applied: true, sharing: publicSharing })],
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'public');

    await expect(
      confirm(page).getByRole('heading', { name: `Make "${pageEditor.name}" public?` }),
    ).toBeVisible();
    await expect(confirm(page)).toContainText(
      'Everyone signed in to slideworks.example can read it, use it in their playbooks and copy it. Only you can edit it.',
    );
    await expect(confirm(page)).toContainText(
      'Your later edits reach their playbooks on the next run.',
    );
    await expect(confirm(page)).toContainText(
      `It brings 2 files: ${privatePage.files[0].name} and ${privatePage.files[1].name}. Other people can download them, and their agents may run them. Check them for passwords and keys first.`,
    );
    expect(bodies(requests, 'putSharing')).toEqual([{ level: 'public', people: [] }]);
    await confirm(page).getByRole('button', { name: 'Make public' }).click();

    await expect(confirm(page)).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
    await expect(share(page)).toBeFocused();
    await expect(pill(page)).toHaveText('Public');
    await expect(page.getByTestId(EDITOR.aboutCard)).toContainText('Public');
    expect(bodies(requests, 'putSharing')).toEqual([
      { level: 'public', people: [] },
      { level: 'public', people: [], confirm: true },
    ]);
  });

  test('making it public does not say only you edit when someone else has Can edit', async ({
    mount,
    page,
  }) => {
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: sharingAt({ teams: [{ ...payments, access: 'write' }] }) },
      putSharing: result({}),
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'public');
    await expect(confirm(page)).toContainText('use it in their playbooks and copy it.');
    await expect(confirm(page)).not.toContainText('Only you can edit it.');
  });

  test('leaving Public asks, and cancel keeps the draft and the level', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: publicPage },
      getSharing: { json: publicSharing },
      putSharing: [asksToLeave, asksToLeave, wentPrivate],
    });
    await mount(<PageEditorHarness />, at);
    await purpose(page).fill('Unsaved edit');
    await chooseAndSave(page, 'private');

    await expect(
      confirm(page).getByRole('heading', { name: `Make "${pageEditor.name}" private?` }),
    ).toBeVisible();
    await expect(confirm(page)).toContainText(
      "It's in 3 playbooks. 1 by other people lose it: the part shows as missing there, and their runs skip it.",
    );
    await expect(confirm(page)).toContainText(
      "Sprint review is public, and a public playbook can't use a private page, so it becomes private too.",
    );
    await confirm(page).getByRole('button', { name: 'Cancel' }).click();

    await expect(confirm(page)).toHaveCount(0);
    await expect(saveSharing(page)).toBeFocused();
    await dialog(page).getByTestId('sharing-cancel').click();
    await expect(share(page)).toBeFocused();
    await expect(pill(page)).toHaveText('Public');
    await expect(purpose(page)).toHaveValue('Unsaved edit');
    expect(bodies(requests, 'putSharing')).toEqual([{ level: 'private', people: [] }]);

    await chooseAndSave(page, 'private');
    await confirm(page).getByRole('button', { name: 'Make both private' }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(pill(page)).toHaveText('Private');
    await expect(purpose(page)).toHaveValue('Unsaved edit');
    expect(bodies(requests, 'putSharing').at(-1)).toEqual({
      level: 'private',
      people: [],
      confirm: true,
    });
    expect(bodies(requests, 'save')).toHaveLength(0);
  });

  test('Escape in the confirmation closes only the confirmation', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: privateSharing },
      putSharing: result({}),
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await level(page, 'public').check();
    await dialog(page).getByTestId('sharing-email-input').fill('mira@team.example');
    await dialog(page).getByTestId('sharing-add-person').click();
    await saveSharing(page).click();
    await expect(confirm(page).getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');

    await expect(confirm(page)).toHaveCount(0);
    await expect(saveSharing(page)).toBeFocused();
    await expect(level(page, 'public')).toBeChecked();
    await expect(dialog(page).getByTestId('sharing-person-email')).toHaveText('mira@team.example');
    expect(bodies(requests, 'putSharing')).toEqual([
      { level: 'public', people: [{ email: 'mira@team.example', access: 'read' }] },
    ]);

    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(share(page)).toBeFocused();
  });

  test('Tab and Shift+Tab stay on the two buttons of the confirmation', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: privateSharing },
      putSharing: result({}),
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'public');
    const cancel = confirm(page).getByRole('button', { name: 'Cancel' });
    const make = confirm(page).getByRole('button', { name: 'Make public' });
    await expect(cancel).toBeFocused();
    for (const [key, next] of [
      ['Tab', make],
      ['Tab', cancel],
      ['Tab', make],
      ['Shift+Tab', cancel],
      ['Shift+Tab', make],
      ['Shift+Tab', cancel],
    ] as const) {
      await page.keyboard.press(key);
      await expect(next).toBeFocused();
    }
  });

  test('a newer revision from the re-read keeps the typed draft', async ({ mount, page }) => {
    const newer = { ...privatePage, revision: publicPage.revision + 1, purpose: 'Changed' };
    const requests = await stubPagesApi(page, {
      get: [{ json: publicPage }, { json: newer }],
      getSharing: { json: publicSharing },
      putSharing: [result({}), result({ applied: true, sharing: privateSharing })],
      save: {
        status: 409,
        json: { error: 'revision_stale', message: 'This page changed after you opened it.' },
      },
    });
    await mount(<PageEditorHarness />, at);
    await purpose(page).fill('Unsaved edit');
    await chooseAndSave(page, 'private');
    await expect(pill(page)).toHaveText('Private');
    await expect.poll(() => bodies(requests, 'get').length).toBe(3);
    await expect(purpose(page)).toHaveValue('Unsaved edit');

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByTestId(EDITOR.conflictCard)).toBeVisible();
    expect(bodies(requests, 'save')).toMatchObject([{ revision: publicPage.revision }]);
  });

  test('the dialog counts from a re-read, and one playbook reads "1 playbook"', async ({
    mount,
    page,
  }) => {
    const requests = await stubPagesApi(page, {
      get: [
        { json: { ...publicPage, usedIn: { yours: [], others: 0 } } },
        { json: { ...publicPage, usedIn: { yours: [], others: 1 } } },
      ],
      getSharing: { json: publicSharing },
      putSharing: result({ othersLosing: 1 }),
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'named');
    await expect(confirm(page)).toContainText(
      "It's in 1 playbook. 1 by other people lose it: the part shows as missing there, and their runs skip it.",
    );
    expect(bodies(requests, 'get')).toHaveLength(2);
  });

  test('a failed re-read shows the server sentence and confirms nothing', async ({
    mount,
    page,
  }) => {
    const message = 'That page is gone.';
    const requests = await stubPagesApi(page, {
      get: [{ json: publicPage }, { status: 404, json: { error: 'not_found', message } }],
      getSharing: { json: publicSharing },
      putSharing: asksToLeave,
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'private');

    await expect(dialog(page).getByTestId('sharing-error')).toHaveText(message);
    await expect(confirm(page)).toHaveCount(0);
    expect(bodies(requests, 'putSharing')).toHaveLength(1);
  });

  test('leaving Public with no other use applies without asking', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: publicPage },
      getSharing: { json: publicSharing },
      putSharing: [result({}), result({ applied: true, sharing: privateSharing })],
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'private');

    await expect(pill(page)).toHaveText('Private');
    await expect(confirm(page)).toHaveCount(0);
    expect(bodies(requests, 'putSharing')).toEqual([
      { level: 'private', people: [] },
      { level: 'private', people: [], confirm: true },
    ]);
  });

  test('a refused save shows in place and changes nothing', async ({ mount, page }) => {
    const message = 'Only the owner can change this page. Duplicate it to make your own copy.';
    await stubPagesApi(page, {
      get: { json: publicPage },
      getSharing: { json: publicSharing },
      putSharing: { status: 400, json: { error: 'not_owner', message } },
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'private');

    await expect(dialog(page).getByTestId('sharing-error')).toHaveText(message);
    await expect(level(page, 'private')).toBeChecked();
    await expect(saveSharing(page)).toBeFocused();
    await expect(pill(page)).toHaveText('Public');
  });

  test('a refusal about the list shows under the field and focuses it', async ({ mount, page }) => {
    const message = 'teams: that team is no longer in Team directory';
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: sharingAt({ teams: [payments] }) },
      putSharing: { status: 400, json: { error: message } },
    });
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'named');

    await expect(dialog(page).locator('#sharing-people-error')).toHaveText(
      'That team is no longer in Team directory',
    );
    await expect(dialog(page).getByTestId('sharing-error')).toHaveCount(1);
    await expect(dialog(page).getByTestId('sharing-email-input')).toBeFocused();
    await expect(pill(page)).toHaveText('Private');
  });

  test('half an email stops Save, and Cancel sends nothing', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { json: privateSharing },
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await dialog(page).getByTestId('sharing-email-input').fill('mira@');
    await saveSharing(page).click();
    await expect(dialog(page).getByTestId('sharing-email-input')).toBeFocused();
    await dialog(page).getByTestId('sharing-cancel').click();
    await expect(share(page)).toBeFocused();
    expect(bodies(requests, 'getSharing')).toHaveLength(1);
    expect(bodies(requests, 'putSharing')).toHaveLength(0);
  });

  test('stays open while a save is on its way', async ({ mount, page }) => {
    const held = gate();
    await stubPagesApi(page, { get: { json: privatePage }, getSharing: { json: privateSharing } });
    await page.route(`**/api/pages/${pageEditor.id}/sharing`, async (route) => {
      if (route.request().method() !== 'PUT') return route.fallback();
      await held.opened;
      return route.fulfill(result({ applied: true, sharing: privateSharing }));
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await saveSharing(page).click();
    await expect(dialog(page).getByTestId('sharing-cancel')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeVisible();
    held.release();
    await expect(dialog(page)).toHaveCount(0);
  });

  test('says why when the sharing cannot be read', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: privatePage },
      getSharing: { status: 404, json: { error: 'Page not found' } },
    });
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await expect(page.getByTestId(IDS.loadError)).toHaveText('Page not found');
  });

  test('the owner gets Share and Delete', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: publicPage } });
    await mount(<PageEditorHarness />, at);
    await expect(share(page)).toBeVisible();
    await expect(page.getByTestId(IDS.access)).toHaveCount(0);
    await page.getByTestId(EDITOR.more).click();
    await expect(page.getByTestId(EDITOR.deleteItem)).toBeVisible();
  });

  test('someone with Can edit renames but neither shares nor deletes', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: { ...theirs, through: 'Payments platform' } } });
    await mount(<PageEditorHarness />, at);
    await expect(pill(page)).toHaveText('Through Payments platform');
    await expect(page.getByTestId(IDS.access)).toHaveText('Can edit');
    await expect(share(page)).toHaveCount(0);
    await expect(page.getByTestId(EDITOR.readOnlyBanner)).toHaveCount(0);
    await page.getByTestId(EDITOR.more).click();
    await expect(page.getByTestId(EDITOR.renameItem)).toBeVisible();
    await expect(page.getByTestId(EDITOR.deleteItem)).toHaveCount(0);
  });

  test('someone with Can view reads it and is told it was shared', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: { ...theirs, canEdit: false } } });
    await mount(<PageEditorHarness />, at);
    await expect(pill(page)).toHaveText('Shared with you');
    await expect(page.getByTestId(IDS.access)).toHaveText('Can view');
    await expect(page.getByTestId(EDITOR.readOnlyBanner)).toContainText(
      'Mira Okafor shared this page with you.',
    );
    await expect(share(page)).toHaveCount(0);
    await expect(page.getByTestId(EDITOR.more)).toHaveCount(0);
    await expect(purpose(page)).toHaveAttribute('readonly', '');
  });

  test('someone with Can edit adds a file and saves', async ({ mount, page }) => {
    const mine = { ...theirs, files: [] };
    const requests = await stubPagesApi(page, {
      get: { json: mine },
      save: { json: { ...mine, revision: mine.revision + 1 } },
    });
    await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at);
    await page.getByTestId(FILES.input).setInputFiles({
      name: 'services.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('a,b\n'),
    });
    await expect(page.getByTestId(FILES.row)).toContainText('New.');
    await page.getByTestId(EDITOR.save).click();
    await expect.poll(() => bodies(requests, 'save')).toMatchObject([{ files: ['pf_Upload1'] }]);
  });

  // Screenshots draw initials: the sample's picture addresses answer nothing here.
  const noPicture = <T extends { pictureUrl: string | null } | null>(avatar: T) =>
    avatar && { ...avatar, pictureUrl: null };
  const drawn = (sharing: ItemSharingView): ItemSharingView => ({
    ...sharing,
    owner: { ...sharing.owner, avatar: noPicture(sharing.owner.avatar) },
    people: sharing.people.map((person) => ({ ...person, avatar: noPicture(person.avatar) })),
  });

  // Screenshot reads are answered for this page's id only.
  async function stubForScreenshot(page: Page, view: PageEditorView, sharing: ItemSharingView) {
    await stubPagesApi(page, { get: { status: 404 }, getSharing: { status: 404 } });
    await page.route(`**/api/pages/${view.id}`, (route) => route.fulfill({ json: view }));
    await page.route(`**/api/pages/${view.id}/sharing`, (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: drawn(sharing) })
        : route.fulfill(
            result({
              othersLosing: sharing.level === 'public' ? 1 : 0,
              playbooksMadePrivate: sharing.level === 'public' ? [review] : [],
            }),
          ),
    );
  }

  test('screenshot: page share dialog', async ({ mount, page }) => {
    const sharing = sharingAt({ level: 'named', people: itemSharing.people, teams: [payments] });
    await stubForScreenshot(page, { ...publicPage, visibility: 'named' }, sharing);
    await mount(<PageEditorHarness />, at);
    await share(page).click();
    await expect(dialog(page).getByTestId('sharing-link')).toBeVisible();
    await expect(page).toHaveScreenshot('page-share-dialog.png');
  });

  test('screenshot: make private dialog', async ({ mount, page }) => {
    await stubForScreenshot(page, publicPage, publicSharing);
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'private');
    await expect(confirm(page)).toBeVisible();
    await expect(page).toHaveScreenshot('make-private-dialog.png');
  });

  test('screenshot: make public dialog', async ({ mount, page }) => {
    await stubForScreenshot(page, privatePage, privateSharing);
    await mount(<PageEditorHarness />, at);
    await chooseAndSave(page, 'public');
    await expect(confirm(page)).toBeVisible();
    await expect(page).toHaveScreenshot('make-public-dialog.png');
  });
});
