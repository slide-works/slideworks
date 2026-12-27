import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { playbookEditor, playbooks } from '../../../test-support/fixtures/playbooks';
import { stubPagesApi } from '../../../test-support/stubPagesApi';
import { stubPlaybooksApi } from '../../../test-support/stubPlaybooksApi';
import type { PlaybookEditorView, PlaybookRowView, PlaybooksView } from '../../types';
import type { PageEditorView } from '../types';
import { PageEditorHarness } from './testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

const theirs: PageEditorView = {
  ...pageEditor,
  canEdit: false,
  isOwner: false,
  through: null,
  owner: 'Mira Okafor',
  usedIn: { yours: [], others: 0 },
};
const row = (id: string, name: string, patch: Partial<PlaybookRowView> = {}): PlaybookRowView => ({
  ...playbooks.mine[0],
  id,
  name,
  shortName: name.toLowerCase().replaceAll(' ', '-'),
  owner: null,
  canEdit: true,
  parts: { pages: 1, ownText: true, missing: 0, files: 0 },
  ...patch,
});
const listOf = (...mine: PlaybookRowView[]): PlaybooksView => ({
  mine,
  sharedWithMe: [],
  public: [],
  notice: null,
});
const saved: PlaybookEditorView = {
  ...playbookEditor,
  id: 'pbk_one',
  name: 'Board update',
  canEdit: true,
  revision: 7,
  // Without the page that is being added.
  parts: playbookEditor.parts.filter((part) => part.pageId !== theirs.id),
};
const one = listOf(row('pbk_one', 'Board update'));

async function open(page: Page, mount: (node: React.JSX.Element, options: object) => unknown) {
  await mount(<PageEditorHarness />, {
    hooksConfig: { route: `/playbooks/pages/${theirs.id}` },
  });
  await page.getByRole('button', { name: 'Add to a playbook…' }).click();
  return page.getByTestId(PAGE_EDITOR_TEST_IDS.addToPlaybookDialog);
}

test.describe('AddToPlaybookDialog', () => {
  test.beforeEach(async ({ page }) => {
    await stubPagesApi(page, { get: { json: theirs } });
  });

  test('adds the page as the last part, by keyboard', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      list: { json: one },
      get: { json: saved },
    });
    const dialog = await open(page, mount);
    await expect(dialog.getByRole('searchbox')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: /Board update/ })).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(dialog.getByRole('status')).toContainText('Added to Board update.');
    await expect(dialog.getByRole('link', { name: 'Open playbook' })).toBeFocused();
    const body = requests.find((request) => request.call === 'save')?.body as {
      revision: number;
      parts: { kind: string; pageId?: string }[];
    };
    expect(body.revision).toBe(7);
    expect(body.parts).toHaveLength(saved.parts.length + 1);
    expect(body.parts.at(-1)).toEqual({ kind: 'page', pageId: theirs.id });

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add to a playbook…' })).toBeFocused();
  });

  test('offers only playbooks the person can edit, and finds one among many', async ({
    mount,
    page,
  }) => {
    const many = Array.from({ length: 30 }, (_, n) => row(`pbk_${n}`, `Talk ${n + 1}`));
    await stubPlaybooksApi(page, {
      list: {
        json: { ...listOf(...many), public: [row('pbk_x', 'Locked talk', { canEdit: false })] },
      },
    });
    const dialog = await open(page, mount);
    await expect(dialog.getByRole('listitem')).toHaveCount(30);
    await dialog.getByRole('searchbox').fill('talk 27');
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await dialog.getByRole('searchbox').fill('locked');
    await expect(dialog).toContainText('No playbook matches.');
  });

  test('says when there is no playbook to add to', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { list: { json: listOf() } });
    const dialog = await open(page, mount);
    await expect(dialog).toContainText('You have no playbooks you can edit yet.');
    await expect(dialog.getByRole('link', { name: 'New playbook' })).toBeVisible();
  });

  test('does not add to a full playbook or one that has the page', async ({ mount, page }) => {
    const requests = await stubPlaybooksApi(page, {
      list: {
        json: listOf(
          row('pbk_full', 'Full one', {
            parts: { pages: 19, ownText: true, missing: 0, files: 0 },
          }),
          row('pbk_one', 'Board update'),
        ),
      },
      get: { json: { ...saved, parts: [{ ...saved.parts[0], pageId: theirs.id }] } },
    });
    const dialog = await open(page, mount);
    const full = dialog.getByRole('button', { name: /Full one/ });
    await expect(full).toContainText('Full: 20 parts');
    await expect(full).toBeDisabled();

    const has = dialog.getByRole('button', { name: /Board update/ });
    await has.click();
    await expect(has).toContainText('Already has this page');
    await expect(has).toBeDisabled();
    expect(requests.filter((request) => request.call === 'save')).toHaveLength(0);
  });

  for (const refusal of [
    {
      name: 'a revision conflict',
      status: 409,
      error: 'revision_stale',
      message: 'This playbook changed after you opened it.',
      shown: 'Board update changed while the page was being added. Choose it again.',
    },
    {
      name: 'a public playbook getting a private page',
      status: 400,
      error: 'public_pages_only',
      message: 'This playbook is public, so it can only use public pages.',
      shown: 'This playbook is public, so it can only use public pages.',
    },
  ]) {
    test(`words ${refusal.name} and can be tried again`, async ({ mount, page }) => {
      const requests = await stubPlaybooksApi(page, {
        list: { json: one },
        get: { json: saved },
        save: [
          { status: refusal.status, json: { error: refusal.error, message: refusal.message } },
          { json: saved },
        ],
      });
      const dialog = await open(page, mount);
      await dialog.getByRole('button', { name: /Board update/ }).click();
      await expect(dialog.getByRole('alert')).toHaveText(refusal.shown);
      await dialog.getByRole('button', { name: /Board update/ }).click();
      await expect(dialog.getByRole('status')).toContainText('Added to Board update.');
      expect(requests.filter((request) => request.call === 'save')).toHaveLength(2);
    });
  }

  test('fits a 360 px phone', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await stubPlaybooksApi(page, {
      list: { json: listOf(row('pbk_long', 'A'.repeat(80))) },
    });
    const dialog = await open(page, mount);
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    expect(await dialog.locator('ul').evaluate((list) => list.scrollWidth - list.clientWidth)).toBe(
      0,
    );
  });
});

test('screenshot: add to a playbook dialog', async ({ mount, page }) => {
  await stubPagesApi(page, { get: { json: theirs } });
  await stubPlaybooksApi(page, {
    list: {
      json: listOf(
        row('pbk_one', 'Board update'),
        row('pbk_two', 'Quarterly platform reliability and capacity review for every team'),
        row('pbk_three', 'Sprint demo'),
      ),
    },
    get: { json: saved },
  });
  const dialog = await open(page, mount);
  await expect(dialog.getByRole('button', { name: /Sprint demo/ })).toBeVisible();
  await expect(dialog.getByRole('searchbox')).toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  await expect(dialog).toHaveScreenshot('add-to-playbook-dialog.png', { caret: 'hide' });
});
