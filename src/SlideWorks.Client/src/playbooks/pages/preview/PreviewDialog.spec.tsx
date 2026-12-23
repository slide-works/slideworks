import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { looks, profile } from '../../../test-support/fixtures/screens';
import { stubPagesApi } from '../../../test-support/stubPagesApi';
import { PageEditorHarness } from '../editor/testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS } from '../editor/testIds';
import type { PageEditorView } from '../types';
import { PAGE_PREVIEW_TEST_IDS as IDS } from './testIds';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const builtIn = { ...looks.templates[0], builtIn: true, version: null, isDefault: false };
const templates = [
  { ...builtIn, ref: 'workshop', name: 'workshop', label: 'Workshop' },
  { ...builtIn, ref: 'talk', name: 'talk', label: 'Talk', isDefault: true },
];
const saved = `Use SlideWorks to preview the page "${own.shortName}" (${own.id})`;

async function stubs(page: Page, view = own, agents = profile.agents) {
  await page.route('**/api/looks', (route) => route.fulfill({ json: { ...looks, templates } }));
  await page.route('**/api/me/profile', (route) => route.fulfill({ json: { ...profile, agents } }));
  return stubPagesApi(page, { get: { json: view } });
}

// Records what Copy writes; `refuse` makes the browser say no.
const fakeClipboard = (page: Page, refuse = false) =>
  page.evaluate((refused) => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          document.body.dataset.copied = text;
          return refused ? Promise.reject(new Error('no')) : Promise.resolve();
        },
      },
    });
  }, refuse);

const copied = (page: Page) => page.evaluate(() => document.body.dataset.copied);
const at = (view: PageEditorView) => ({ hooksConfig: { route: `/playbooks/pages/${view.id}` } });

test.describe('page preview', () => {
  test('copy gives the message for a saved page, and the template changes it', async ({
    mount,
    page,
  }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await fakeClipboard(page);
    await page.getByTestId(IDS.open).click();

    const select = page.getByTestId(IDS.template);
    await expect(select.locator('option')).toHaveText(['Default template (Talk)', 'Workshop']);
    await expect(page.getByTestId(IDS.unsaved)).toHaveCount(0);
    await expect(page.getByTestId(IDS.connect)).toHaveCount(0);
    await expect(page.getByTestId(IDS.dialog)).toContainText(
      `slideworks-previews/${own.shortName} until the next preview of this page.`,
    );

    await page.getByTestId(IDS.copy).click();
    await expect(page.getByTestId(IDS.copy)).toHaveText('Copied');
    expect(await copied(page)).toBe(`${saved}: call try_page and follow its steps.`);

    await select.selectOption('workshop');
    await expect(page.getByTestId(IDS.copy)).toHaveText('Copy');
    await page.getByTestId(IDS.copy).click();
    expect(await copied(page)).toBe(
      `${saved} on the template "workshop": call try_page and follow its steps.`,
    );
  });

  test('copy carries unsaved text', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await fakeClipboard(page);
    await page.getByLabel('Text', { exact: true }).fill('## Edited');
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.unsaved)).toHaveText(
      'This previews the text as it is now, without saving it.',
    );
    await page.getByTestId(IDS.copy).click();
    expect(await copied(page)).toBe(
      `${saved}: call try_page with the text below as text, and follow its steps.\n\nUse this text, which isn't saved yet:\n\n## Edited`,
    );
  });

  test('copy gives the new page message', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, { hooksConfig: { route: '/playbooks/pages/new' } });
    await fakeClipboard(page);
    await page.getByLabel('Text', { exact: true }).fill('## New');
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.dialog)).toContainText('slideworks-previews/new-page');
    await page.getByTestId(IDS.copy).click();
    expect(await copied(page)).toBe(
      "Use SlideWorks to preview a new page: call try_page with the text below as text, and follow its steps.\n\nUse this text, which isn't saved yet:\n\n## New",
    );
  });

  test('a refused copy selects the message and says so', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await fakeClipboard(page, true);
    await page.getByTestId(IDS.open).click();
    await page.getByTestId(IDS.copy).click();
    await expect(page.getByTestId(IDS.refused)).toHaveText(
      "Your browser didn't allow copying. Select the text above and copy it yourself.",
    );
    expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(
      `${saved}: call try_page and follow its steps.`,
    );
  });

  test("someone else's public page has Preview", async ({ mount, page }) => {
    const theirs = { ...pageEditor, canEdit: false, owner: 'Mira Okafor' };
    await stubs(page, theirs);
    await mount(<PageEditorHarness />, at(theirs));
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.message)).toContainText(saved);
    await page.getByTestId(IDS.close).click();
    await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  });

  test('blank text turns Preview off', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await expect(page.getByTestId(IDS.open)).toBeEnabled();
    await page.getByLabel('Text', { exact: true }).fill('  \n ');
    await expect(page.getByTestId(IDS.open)).toBeDisabled();
    await expect(page.getByTestId(IDS.emptyHint)).toHaveText('Write some text first.');
    await expect(page.getByTestId(PAGE_EDITOR_TEST_IDS.save)).toBeEnabled();
  });

  test('with no agent connected it links to the profile', async ({ mount, page }) => {
    await stubs(page, own, []);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await page.getByTestId(IDS.connect).getByRole('link', { name: 'Connect one' }).click();
    await expect(page.getByTestId('location')).toHaveText('/profile');
  });

  test('screenshot: preview dialog', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.template)).toHaveValue('');
    await expect(page).toHaveScreenshot('page-preview-dialog.png');
  });
});
