import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import type { ItemSharingView } from '../../api/types';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import { itemSharing } from '../../test-support/fixtures/screens';
import { stubPlaybooksApi } from '../../test-support/stubPlaybooksApi';
import { stubTeamsApi } from '../../test-support/stubTeamsApi';
import { EditorHeaderHarness } from '../editor/testing/EditorHeaderHarness';
import type { PlaybookEditorView } from '../types';
import { PLAYBOOK_SHARE_TEST_IDS } from './testIds';

const own: PlaybookEditorView = {
  ...playbookEditor,
  canEdit: true,
  isOwner: true,
  source: 'yours',
  through: null,
  shared: { people: 2, teams: 1 },
  owner: null,
  visibility: 'named',
};
const PRIVATE_PAGES =
  "It uses 1 private page, Stakeholder voice. A public playbook can only use public pages, or people who run it would get text they can't see.";
const refusedForPages = {
  status: 400,
  json: { error: 'private_pages', message: PRIVATE_PAGES },
};
const result = (sharing: ItemSharingView) => ({
  status: 200,
  json: { applied: true, othersLosing: 0, playbooksMadePrivate: [], sharing },
});
const PEOPLE = [
  { email: 'alex@team.example', access: 'write' },
  { email: 'mira@team.example', access: 'read' },
];
const TEAMS = [{ id: 'grp_Pm4tQx8Vn2Ra', access: 'read' }];

// Screenshots draw initials: the sample's picture addresses answer nothing here.
const noPicture = <T extends { pictureUrl: string | null } | null>(avatar: T) =>
  avatar && { ...avatar, pictureUrl: null };
const drawn = {
  getSharing: {
    status: 200,
    json: {
      ...itemSharing,
      owner: { ...itemSharing.owner, avatar: noPicture(itemSharing.owner.avatar) },
      people: itemSharing.people.map((person) => ({ ...person, avatar: noPicture(person.avatar) })),
    },
  },
};

type Stubs = Parameters<typeof stubPlaybooksApi>[1];
type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

async function open(mount: Mount, page: Page, stubs: Stubs = {}) {
  await stubTeamsApi(page);
  const requests = await stubPlaybooksApi(page, stubs);
  await mount(<EditorHeaderHarness view={own} />);
  await page.getByRole('button', { name: 'Share' }).click();
  const dialog = page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.dialog);
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeVisible();
  const puts = () => requests.filter((r) => r.call === 'putSharing').map((r) => r.body);
  return { dialog, puts };
}
const level = (dialog: Locator, name: string) => dialog.getByRole('radio', { name, exact: true });
const save = (dialog: Locator) => dialog.getByRole('button', { name: 'Save' }).click();
const share = (page: Page) => page.getByRole('button', { name: 'Share' });

test.describe('PlaybookShareDialog', () => {
  test('words the dialog as designed', async ({ mount, page }) => {
    const { dialog } = await open(mount, page);
    await expect(dialog.getByRole('heading', { name: 'Share this playbook' })).toBeVisible();
    await expect(dialog).toContainText('Who can find and run it, and who can edit it with you.');
    await expect(dialog).toContainText(
      "Only you, and agents signed in as you. People and teams below can't open it until you switch back.",
    );
    await expect(dialog).toContainText(
      'Everyone signed in to slideworks.example can find it, run it and duplicate it.',
    );
    await expect(dialog).toContainText('They sign in with their own email.');
    await expect(level(dialog, 'Only people and teams below')).toBeChecked();
    await expect(dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.agentsNote)).toHaveText(
      'People with Can edit can use their own agents on this playbook.',
    );
    await expect(dialog.getByTestId('sharing-link')).toHaveText(itemSharing.link);
    await expect(dialog.getByRole('button', { name: 'Copy link' })).toBeVisible();
  });

  test('with nobody listed Private says nothing of people below', async ({ mount, page }) => {
    const { dialog } = await open(mount, page, {
      getSharing: { status: 200, json: { ...itemSharing, people: [], teams: [] } },
    });
    await expect(dialog).toContainText('Only you, and agents signed in as you.');
    await expect(dialog).not.toContainText("can't open it until you switch back");
  });

  const LEVELS = [
    { name: 'Private', sent: { level: 'private' } },
    { name: 'Public', sent: { level: 'public', everyone: 'read' } },
    { name: 'Only people and teams below', sent: { level: 'named' } },
  ];
  for (const { name, sent } of LEVELS) {
    test(`saves ${name} with what it shows and gives focus back to Share`, async ({
      mount,
      page,
    }) => {
      const { dialog, puts } = await open(mount, page);
      await level(dialog, name).check();
      await save(dialog);
      await expect(dialog).toHaveCount(0);
      await expect(share(page)).toBeFocused();
      expect(puts()).toEqual([{ ...sent, people: PEOPLE, teams: TEAMS }]);
    });
  }

  test('saves Public with Can edit and warns about it', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page);
    await level(dialog, 'Public').check();
    const warning = dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.everyoneWarning);
    await expect(dialog).toContainText('Only you, and anyone below with Can edit, can change it.');
    await expect(warning).toHaveCount(0);

    await dialog.getByLabel('Everyone signed in').selectOption('write');
    await expect(warning).toHaveText(
      'Anyone signed in can change this playbook, and what they save is used the next time anyone runs it. There are no versions to go back to, so duplicate it first if you want to keep a copy.',
    );
    await expect(dialog).toContainText(
      'This includes people and teams below set to Can view. Only you can share it or delete it.',
    );
    await save(dialog);
    await expect(dialog).toHaveCount(0);
    expect(puts()).toEqual([{ level: 'public', everyone: 'write', people: PEOPLE, teams: TEAMS }]);
  });

  test('leaves teams out when there were none and there are none', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page, {
      getSharing: { status: 200, json: { ...itemSharing, teams: [], directory: null } },
    });
    await expect(level(dialog, 'Only people below')).toBeChecked();
    await save(dialog);
    await expect(dialog).toHaveCount(0);
    expect(puts()).toEqual([{ level: 'named', people: PEOPLE }]);
  });

  test('names the private pages only for people and teams with someone listed', async ({
    mount,
    page,
  }) => {
    const { dialog } = await open(mount, page);
    const note = dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.privateNote);
    await expect(note).toHaveText(
      "This playbook uses 1 private page, Stakeholder voice. People and teams below who can't open it get the playbook without that part. To include it, share the page with them.",
    );
    await level(dialog, 'Public').check();
    await expect(note).toHaveCount(0);
    await level(dialog, 'Only people and teams below').check();
    await expect(note).toBeVisible();

    await dialog.getByRole('button', { name: 'Remove Payments platform' }).click();
    await dialog.getByRole('button', { name: /^Remove (Alex|alex)/ }).click();
    await dialog.getByRole('button', { name: /^Remove mira/ }).click();
    await expect(dialog.getByTestId('sharing-person')).toHaveCount(0);
    await expect(note).toHaveCount(0);
  });

  test('cancelling Make both public leaves the dialog as it was', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page, { putSharing: refusedForPages });
    await level(dialog, 'Public').check();
    await dialog.getByLabel('Everyone signed in').selectOption('write');
    await dialog.getByRole('button', { name: /^Remove mira/ }).click();
    await save(dialog);

    const confirm = page.getByTestId('page-visibility-dialog');
    await expect(
      confirm.getByRole('heading', { name: `Make "${own.name}" public?` }),
    ).toBeVisible();
    await expect(confirm).toContainText(PRIVATE_PAGES);
    await confirm.getByRole('button', { name: 'Cancel' }).click();

    await expect(confirm).toHaveCount(0);
    await expect(level(dialog, 'Public')).toBeChecked();
    await expect(dialog.getByLabel('Everyone signed in')).toHaveValue('write');
    await expect(dialog.getByTestId('sharing-person')).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: 'Save' })).toBeFocused();
    expect(puts()).toHaveLength(1);
  });

  test('Esc on Make both public closes only the confirmation', async ({ mount, page }) => {
    const { dialog } = await open(mount, page, { putSharing: refusedForPages });
    await level(dialog, 'Public').check();
    await save(dialog);
    const confirm = page.getByTestId('page-visibility-dialog');
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(confirm).toHaveCount(0);
    await expect(level(dialog, 'Public')).toBeChecked();
  });

  test('Make both public saves the same again with makePagesPublic', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page, {
      putSharing: [refusedForPages, result({ ...itemSharing, level: 'public' })],
    });
    await level(dialog, 'Public').check();
    await save(dialog);
    await page.getByRole('button', { name: 'Make both public' }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(share(page)).toBeFocused();
    const sent = { level: 'public', everyone: 'read', people: PEOPLE, teams: TEAMS };
    expect(puts()).toEqual([sent, { ...sent, makePagesPublic: true }]);
  });

  test('a refused Make both public closes the confirmation and says why', async ({
    mount,
    page,
  }) => {
    const { dialog } = await open(mount, page, {
      putSharing: [
        refusedForPages,
        { status: 403, json: { error: 'not_owner', message: 'Only its owner can do that.' } },
      ],
    });
    await level(dialog, 'Public').check();
    await save(dialog);
    await page.getByRole('button', { name: 'Make both public' }).click();

    await expect(page.getByTestId('page-visibility-dialog')).toHaveCount(0);
    await expect(dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.error)).toHaveText(
      'Only its owner can do that.',
    );
    await expect(level(dialog, 'Public')).toBeChecked();
  });

  const REFUSALS = [
    {
      what: 'a refusal',
      answer: { status: 500, json: { error: 'Could not change that.' } },
      id: PLAYBOOK_SHARE_TEST_IDS.error,
      text: 'Could not change that.',
    },
    {
      what: 'the share limit',
      answer: { status: 429, json: { error: 'You can share with 10 new people an hour.' } },
      id: PLAYBOOK_SHARE_TEST_IDS.limitError,
      text: 'Not shared.You can share with 10 new people an hour.Nothing was saved and no emails went out.',
    },
    {
      what: 'no answer',
      answer: 'network-down' as const,
      id: PLAYBOOK_SHARE_TEST_IDS.error,
      text: "Can't reach SlideWorks.",
    },
  ];
  for (const { what, answer, id, text } of REFUSALS) {
    test(`shows ${what} in place and keeps what was chosen`, async ({ mount, page }) => {
      const { dialog } = await open(mount, page, { putSharing: answer });
      await level(dialog, 'Private').check();
      await save(dialog);
      await expect(dialog.getByTestId(id)).toHaveText(text);
      await expect(level(dialog, 'Private')).toBeChecked();
      await expect(dialog.getByRole('button', { name: 'Save' })).toBeFocused();
    });
  }

  test('shows a refusal about the list under the field and focuses it', async ({ mount, page }) => {
    const error = 'teams: that team is no longer in Team directory';
    const { dialog } = await open(mount, page, { putSharing: { status: 400, json: { error } } });
    await save(dialog);
    await expect(dialog.getByTestId('sharing-error')).toHaveText(
      'That team is no longer in Team directory',
    );
    await expect(dialog.getByTestId('sharing-email-input')).toBeFocused();
    await expect(dialog.getByTestId('sharing-team')).toHaveCount(1);
  });

  test('sends nothing while what is typed is not a full email', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page);
    await dialog.getByTestId('sharing-email-input').fill('kai@team');
    await save(dialog);
    await expect(dialog.getByTestId('sharing-email-input')).toBeFocused();
    await expect(dialog).toBeVisible();
    expect(puts()).toEqual([]);
  });

  test('reads what was saved when it is opened again', async ({ mount, page }) => {
    const saved: ItemSharingView = {
      ...itemSharing,
      level: 'public',
      everyone: 'write',
      people: [],
    };
    const { dialog } = await open(mount, page, {
      getSharing: [
        { status: 200, json: itemSharing },
        { status: 200, json: saved },
      ],
      putSharing: result(saved),
    });
    await level(dialog, 'Public').check();
    await save(dialog);
    await expect(dialog).toHaveCount(0);

    await share(page).click();
    await expect(level(dialog, 'Public')).toBeChecked();
    await expect(dialog.getByLabel('Everyone signed in')).toHaveValue('write');
    await expect(dialog.getByTestId('sharing-team')).toHaveCount(1);
    await expect(dialog.getByTestId('sharing-person')).toHaveCount(0);
  });

  test('Cancel saves nothing and gives focus back to Share', async ({ mount, page }) => {
    const { dialog, puts } = await open(mount, page);
    await level(dialog, 'Private').check();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(share(page)).toBeFocused();
    expect(puts()).toEqual([]);
  });

  test('says why when it cannot be read', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      getSharing: { status: 404, json: { error: 'That playbook is gone.' } },
    });
    await mount(<EditorHeaderHarness view={own} />);
    await share(page).click();
    await expect(page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.loadError)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(share(page)).toBeFocused();
  });

  test('screenshot: playbook share dialog at Public', async ({ mount, page }) => {
    const { dialog } = await open(mount, page, drawn);
    await level(dialog, 'Public').check();
    await dialog.getByLabel('Everyone signed in').selectOption('write');
    await expect(page).toHaveScreenshot('playbook-share-public.png');
  });

  test('screenshot: playbook share dialog for people and teams', async ({ mount, page }) => {
    await open(mount, page, drawn);
    await expect(page).toHaveScreenshot('playbook-share-named.png');
  });

  test('screenshot: make both public dialog', async ({ mount, page }) => {
    const { dialog } = await open(mount, page, { ...drawn, putSharing: refusedForPages });
    await level(dialog, 'Public').check();
    await save(dialog);
    await expect(page.getByTestId('page-visibility-dialog')).toBeVisible();
    await expect(page).toHaveScreenshot('make-both-public-dialog.png');
  });
});
