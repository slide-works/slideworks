import { test, expect } from '@playwright/experimental-ct-react';
import { pages } from '../../../test-support/fixtures/pages';
import { stubPagesApi } from '../../../test-support/stubPagesApi';
import { PICKER_TEST_IDS } from '../../pages/picker/testIds';
import { playbookEditor } from '../../../test-support/fixtures/playbooks';
import { PAGES_TEST_IDS } from '../../pages/testIds';
import type { PlaybookEditorView, PlaybookPartView } from '../../types';
import { PartsEditorHarness } from './testing/PartsEditorHarness';
import { PARTS_TEST_IDS } from './testIds';

const own: PlaybookEditorView = { ...playbookEditor, canEdit: true, owner: null };

const order = (page: import('playwright/test').Page) => page.getByTestId('harness-parts');

test.describe('PartsEditor', () => {
  test('parts list moves, removes and adds own text back', async ({ mount, page }) => {
    await mount(<PartsEditorHarness view={own} />);
    await expect(order(page)).toHaveText('pg_K3m9QaV2xR8t,pg_Rb8vJm4Xt6Ne,prompt,pg_Wd5nHc7Pz2Lq');
    await page.getByRole('button', { name: 'Move House deck rules up' }).click();
    await expect(order(page)).toHaveText('pg_Rb8vJm4Xt6Ne,pg_K3m9QaV2xR8t,prompt,pg_Wd5nHc7Pz2Lq');
    await page.getByRole('button', { name: 'Move ShipLean sprint data down' }).click();
    await expect(order(page)).toHaveText('pg_Rb8vJm4Xt6Ne,prompt,pg_K3m9QaV2xR8t,pg_Wd5nHc7Pz2Lq');
    await page.getByRole('button', { name: 'Remove own text' }).click();
    await expect(order(page)).toHaveText('pg_Rb8vJm4Xt6Ne,pg_K3m9QaV2xR8t,pg_Wd5nHc7Pz2Lq');
    await expect(page.getByLabel('Prompt', { exact: true })).toHaveCount(0);
    await page.getByTestId(PARTS_TEST_IDS.addOwn).click();
    await expect(order(page)).toHaveText('pg_Rb8vJm4Xt6Ne,pg_K3m9QaV2xR8t,pg_Wd5nHc7Pz2Lq,prompt');
    // The own text comes back as an empty block, and takes focus.
    await expect(page.getByLabel('Prompt', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Prompt', { exact: true })).toBeFocused();
    await expect(page.getByTestId(PARTS_TEST_IDS.addOwn)).toHaveCount(0);
  });

  test('missing part shows who and when, and Find another replaces it in place', async ({
    mount,
    page,
  }) => {
    await mount(<PartsEditorHarness view={own} />);
    const missing = page.getByTestId(PARTS_TEST_IDS.missing);
    await expect(missing).toHaveText(
      'Sam Rivera made this page private on 16 Dec 2026. Runs skip this part, and the agent says so at the end.',
    );
    await page.getByTestId(PARTS_TEST_IDS.findAnother).click();
    // The picker is C3b's; here it only has to open. The pick itself is covered by partsModel.test.ts (placePage).
    await expect(page.getByTestId(PAGES_TEST_IDS.picker)).toBeVisible();
    await expect(page.getByTestId(PARTS_TEST_IDS.remove)).toHaveCount(4);
  });

  test('a deleted page says who deleted it', async ({ mount, page }) => {
    const gone: PlaybookPartView = {
      ...playbookEditor.parts[3],
      missing: { why: 'deleted', since: '17 Dec 2026' },
    };
    await mount(<PartsEditorHarness view={{ ...own, parts: [playbookEditor.parts[0], gone] }} />);
    await expect(page.getByTestId(PARTS_TEST_IDS.missing)).toHaveText(
      'Sam Rivera deleted this page on 17 Dec 2026. Runs skip this part.',
    );
  });

  test('meter turns amber over 50,000 and Save stays on', async ({ mount, page }) => {
    await mount(<PartsEditorHarness view={own} />);
    const meter = page.getByTestId(PARTS_TEST_IDS.meter);
    await expect(meter).toHaveText('935 / 50,000 characters joined · 2 files');
    await expect(meter).toHaveAttribute('data-over', 'false');
    await page.getByLabel('Prompt', { exact: true }).fill('x'.repeat(50_000));
    await expect(meter).toHaveText('50,629 / 50,000 characters joined · 2 files');
    await expect(meter).toHaveAttribute('data-over', 'true');
    await expect(page.getByTestId(PARTS_TEST_IDS.meterNote)).toBeVisible();
  });

  test('add is disabled at 20 parts', async ({ mount, page }) => {
    const pages = Array.from({ length: 19 }, (_, i) => ({
      ...playbookEditor.parts[0],
      pageId: `pg_${i}`,
    }));
    await mount(
      <PartsEditorHarness view={{ ...own, parts: [...pages, playbookEditor.parts[2]] }} />,
    );
    await expect(page.getByTestId(PARTS_TEST_IDS.add)).toBeDisabled();
    await expect(page.getByTestId(PARTS_TEST_IDS.addHint)).toHaveText(
      'A playbook can have up to 20 parts.',
    );
  });

  test("someone else's playbook shows parts read only", async ({ mount, page }) => {
    await mount(<PartsEditorHarness view={own} readOnly />);
    await expect(page.getByTestId(PARTS_TEST_IDS.view)).toHaveCount(2);
    await expect(page.getByTestId(PARTS_TEST_IDS.moveUp)).toHaveCount(0);
    await expect(page.getByTestId(PARTS_TEST_IDS.remove)).toHaveCount(0);
    await expect(page.getByTestId(PARTS_TEST_IDS.add)).toHaveCount(0);
    await expect(page.getByTestId(PARTS_TEST_IDS.findAnother)).toHaveCount(0);
    await expect(page.getByLabel('Prompt', { exact: true })).toHaveJSProperty('readOnly', true);
    const view = page.getByRole('button', { name: 'View House deck rules' });
    await view.click();
    // Over the page, not under the list, and closing gives focus back.
    await expect(page.getByRole('dialog')).toBeInViewport();
    await expect(page.getByTestId(PAGES_TEST_IDS.viewPanel)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(PAGES_TEST_IDS.viewPanel)).toHaveCount(0);
    await expect(view).toBeFocused();
  });

  test('shows each page as Private or Public', async ({ mount, page }) => {
    const privatePage: PlaybookPartView = { ...playbookEditor.parts[1], visibility: 'private' };
    await mount(
      <PartsEditorHarness view={{ ...own, parts: [playbookEditor.parts[0], privatePage] }} />,
    );
    const meta = page.getByTestId(PARTS_TEST_IDS.partMeta);
    await expect(meta.nth(0)).toContainText('Public');
    await expect(meta.nth(1)).toContainText('Private');
  });

  test('names each Find another page button by its part', async ({ mount, page }) => {
    const other: PlaybookPartView = {
      ...playbookEditor.parts[3],
      pageId: 'pg_other',
      name: 'Other voice',
    };
    await mount(<PartsEditorHarness view={{ ...own, parts: [playbookEditor.parts[3], other] }} />);
    await expect(
      page.getByRole('button', { name: 'Find another page… for Stakeholder voice' }),
    ).toHaveCount(1);
    await expect(
      page.getByRole('button', { name: 'Find another page… for Other voice' }),
    ).toHaveCount(1);
  });

  test('a page can be in the list twice', async ({ mount, page }) => {
    const twice = [playbookEditor.parts[0], playbookEditor.parts[0]];
    await mount(<PartsEditorHarness view={{ ...own, parts: twice }} />);
    await expect(page.getByTestId(PARTS_TEST_IDS.part)).toHaveCount(2);
  });

  test('Remove moves focus to the next row, then to Add when none is left', async ({
    mount,
    page,
  }) => {
    await mount(
      <PartsEditorHarness
        view={{ ...own, parts: [playbookEditor.parts[0], playbookEditor.parts[1]] }}
      />,
    );
    await page.getByRole('button', { name: 'Remove ShipLean sprint data' }).click();
    await expect(page.getByRole('button', { name: 'View House deck rules' })).toBeFocused();
    await page.getByRole('button', { name: 'Remove House deck rules' }).click();
    await expect(page.getByTestId(PARTS_TEST_IDS.add)).toBeFocused();
  });

  for (const { files, filesChanged, says, total } of [
    { files: 0, filesChanged: null, says: null, total: '' },
    {
      files: 1,
      filesChanged: '3 days ago',
      says: '1 file, changed 3 days ago',
      total: ' · 1 file',
    },
    {
      files: 2,
      filesChanged: '3 days ago',
      says: '2 files, changed 3 days ago',
      total: ' · 2 files',
    },
  ]) {
    test(`a part and the meter count ${files} files`, async ({ mount, page }) => {
      const part: PlaybookPartView = { ...playbookEditor.parts[0], files, filesChanged };
      await mount(<PartsEditorHarness view={{ ...own, parts: [part] }} />);
      const meta = page.getByTestId(PARTS_TEST_IDS.partMeta);
      await expect(meta).toHaveText(
        `shiplean-sprint-data · by Sam Rivera · Public · 360 characters${says === null ? '' : ` · ${says}`}`,
      );
      await expect(page.getByTestId(PARTS_TEST_IDS.meter)).toHaveText(
        `360 / 50,000 characters joined${total}`,
      );
    });
  }

  test('the total adds up over parts and follows an unsaved remove and add', async ({
    mount,
    page,
  }) => {
    await stubPagesApi(page);
    const [first, second, , gone] = playbookEditor.parts;
    const one: PlaybookPartView = { ...second, files: 1, filesChanged: '2 days ago' };
    await mount(<PartsEditorHarness view={{ ...own, parts: [first, one, gone] }} />);
    const meter = page.getByTestId(PARTS_TEST_IDS.meter);
    await expect(meter).toContainText('· 3 files');
    await expect(page.getByTestId(PARTS_TEST_IDS.missing)).not.toContainText('file');

    await page.getByRole('button', { name: 'Remove ShipLean sprint data' }).click();
    await expect(meter).toContainText('· 1 file');
    await expect(meter).not.toContainText('files');

    const added = pages.pages.find((row) => row.files === 2)!;
    await page.getByTestId(PARTS_TEST_IDS.add).click();
    await page.getByTestId(PICKER_TEST_IDS.row(added.id)).click();
    await page.getByTestId(PICKER_TEST_IDS.add).click();
    await expect(meter).toContainText('· 3 files');
    // Not saved yet, so the server has not worded when the files changed.
    await expect(page.getByTestId(PARTS_TEST_IDS.partMeta).last()).toHaveText(
      /characters · 2 files$/,
    );
  });
});
