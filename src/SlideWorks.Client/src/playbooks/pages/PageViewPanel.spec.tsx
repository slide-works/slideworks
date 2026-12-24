import { test, expect } from '@playwright/experimental-ct-react';
import { pageEditor } from '../../test-support/fixtures/pages';
import { stubPagesApi } from '../../test-support/stubPagesApi';
import { PAGE_FILES_TEST_IDS } from './files/testIds';
import { PageViewPanel } from './PageViewPanel';
import { PICKER_TEST_IDS } from './picker/testIds';

test.describe('PageViewPanel', () => {
  test('view panel shows the page read only', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, {
      get: { json: { ...pageEditor, owner: 'Alex Chen', visibility: 'public' } },
    });
    let closed = 0;
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => closed++} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelName)).toHaveText(pageEditor.name);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelOwner)).toHaveText('By Alex Chen');
    await expect(page.getByTestId(PICKER_TEST_IDS.panelVisibility)).toHaveText('Public');
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveText(pageEditor.text);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    expect(requests.map((r) => r.id)).toEqual([pageEditor.id]);
    await page.getByTestId(PICKER_TEST_IDS.panelClose).click();
    expect(closed).toBe(1);
  });

  for (const { who, view, says } of [
    {
      who: 'through a team',
      view: { isOwner: false, through: 'Payments platform', shared: null },
      says: 'Through Payments platform',
    },
    {
      who: 'by email',
      view: { isOwner: false, through: null, shared: null },
      says: 'Shared with you',
    },
    {
      who: 'to its owner',
      view: { isOwner: true, through: null, shared: { people: 2, teams: 1 } },
      says: '1 team and 2 named viewers',
    },
  ]) {
    test(`view panel words a shared page ${who}`, async ({ mount, page }) => {
      await stubPagesApi(page, { get: { json: { ...pageEditor, visibility: 'named', ...view } } });
      await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
      await expect(page.getByTestId(PICKER_TEST_IDS.panelVisibility)).toHaveText(says);
    });
  }

  test('view panel says when the page is gone', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { status: 404, json: { error: 'not_found', message: 'Not found.' } },
    });
    await mount(<PageViewPanel pageId="pg_gone" onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelGone)).toHaveText(
      "This page isn't there for you any more. Its owner may have made it private or deleted it.",
    );
  });

  test('view panel renders nothing while closed', async ({ mount, page }) => {
    await stubPagesApi(page);
    await mount(<PageViewPanel pageId={null} onClose={() => {}} />);
    await expect(page.getByTestId('page-view-panel')).toHaveCount(0);
  });

  test('view panel never shows an earlier answer while a reopened page loads', async ({
    mount,
    page,
  }) => {
    const gone = { status: 404, json: { error: 'not_found', message: 'Not found.' } };
    await stubPagesApi(page, { get: [{ json: pageEditor }, gone] });
    const component = await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveText(pageEditor.text);
    await component.update(<PageViewPanel pageId={null} onClose={() => {}} />);
    await component.update(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveCount(0);
    await expect(page.getByTestId(PICKER_TEST_IDS.panelGone)).toBeVisible();
    await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toHaveCount(0);
  });

  for (const count of [0, 1, 2]) {
    test(`view panel lists ${count} files`, async ({ mount, page }) => {
      const files = pageEditor.files.slice(0, count);
      await stubPagesApi(page, { get: { json: { ...pageEditor, files } } });
      await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
      await expect(page.getByTestId(PICKER_TEST_IDS.panelText)).toBeVisible();
      await expect(page.getByTestId(PAGE_FILES_TEST_IDS.section)).toHaveCount(count === 0 ? 0 : 1);
      await expect(page.getByTestId(PAGE_FILES_TEST_IDS.row)).toContainText(
        files.map((file) => file.name),
      );
      // The person's own page needs no warning about someone else's files.
      await expect(page.getByTestId(PAGE_FILES_TEST_IDS.note)).toHaveCount(0);
    });
  }

  test("view panel opens a text file of someone else's page as plain text", async ({
    mount,
    page,
  }) => {
    const [script, sheet] = pageEditor.files;
    await stubPagesApi(page, { get: { json: { ...pageEditor, owner: 'Sam Rivera' } } });
    await page.route(`**/api/page-files/${script.id}/content`, (route) =>
      route.fulfill({ contentType: 'text/plain', body: 'print("<b>hi</b>")' }),
    );
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.note)).toHaveText(
      "These files are Sam Rivera's. An agent that runs a playbook with this page may run them on your laptop, so check them first.",
    );
    const rows = page.getByTestId(PAGE_FILES_TEST_IDS.row);
    await expect(rows.nth(0)).toContainText(`1.4 KB · changed ${script.changed}`);
    await expect(rows.nth(1)).toContainText('not text, so it can’t be shown here');
    await expect(rows.nth(1).getByTestId(PAGE_FILES_TEST_IDS.view)).toHaveCount(0);
    await page.route(`**/api/page-files/${sheet.id}/content`, (route) =>
      route.fulfill({ body: 'bytes' }),
    );
    const saved = page.waitForEvent('download');
    await page.getByRole('button', { name: `Download ${sheet.name}` }).click();
    expect((await saved).suggestedFilename()).toBe(sheet.name);

    await page.getByRole('button', { name: `View ${script.name}` }).click();
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.contents)).toHaveText('print("<b>hi</b>")');
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.dialog)).toContainText(
      `1.4 KB · 1 line · from the page ${pageEditor.name} by Sam Rivera`,
    );
    await page.getByTestId(PAGE_FILES_TEST_IDS.close).click();
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.dialog)).toHaveCount(0);
  });

  test('view panel says when a file went away', async ({ mount, page }) => {
    const [script] = pageEditor.files;
    await stubPagesApi(page, { get: { json: { ...pageEditor, owner: 'Sam Rivera' } } });
    await page.route(`**/api/page-files/${script.id}/content`, (route) =>
      route.fulfill({ status: 404 }),
    );
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    await page.getByRole('button', { name: `View ${script.name}` }).click();
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.error)).toHaveText(
      `Couldn't open ${script.name}. Sam Rivera removed it or made the page private.`,
    );
  });

  test('view panel drops the error and a late answer when another file is chosen', async ({
    mount,
    page,
  }) => {
    const [script] = pageEditor.files;
    const [gone, slow, quick] = ['gone.py', 'slow.py', 'quick.py'].map((name) => ({
      ...script,
      id: `pf_${name}`,
      name,
    }));
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await stubPagesApi(page, { get: { json: { ...pageEditor, files: [gone, slow, quick] } } });
    await page.route('**/api/page-files/*/content', async (route) => {
      const url = route.request().url();
      if (url.includes(gone.id)) return route.fulfill({ status: 404 });
      if (url.includes(slow.id)) await held;
      return route.fulfill({ contentType: 'text/plain', body: url.includes(slow.id) ? 'a' : 'b' });
    });
    await mount(<PageViewPanel pageId={pageEditor.id} onClose={() => {}} />);
    const view = (name: string) => page.getByRole('button', { name: `View ${name}` }).click();

    await view(gone.name);
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.error)).toContainText(gone.name);
    await view(slow.name);
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.error)).toHaveCount(0);
    await view(quick.name);
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.contents)).toHaveText('b');
    const late = page.waitForResponse((response) => response.url().includes(slow.id));
    release();
    await (await late).finished();
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.contents)).toHaveText('b');
    await expect(page.getByTestId(PAGE_FILES_TEST_IDS.dialog)).toContainText(quick.name);
  });
});
