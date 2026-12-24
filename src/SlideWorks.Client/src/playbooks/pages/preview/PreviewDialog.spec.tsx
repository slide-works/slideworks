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
  await page.route('**/api/preview-setting', (route) =>
    route.fulfill({ json: { serverPreviews: false } }),
  );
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

// Holds the setting's answer until `answer` is called; a later route wins over the one in `stubs`.
async function heldSetting(page: Page, status: number, serverPreviews = false) {
  let answer = () => {};
  const hold = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route('**/api/preview-setting', async (route) => {
    await hold;
    await route.fulfill({ status, json: { serverPreviews } });
  });
  return () => {
    const answered = page.waitForResponse('**/api/preview-setting');
    answer();
    return answered;
  };
}

const notes = (page: Page) => page.getByTestId(IDS.dialog).getByRole('listitem');
const dialogHeight = async (page: Page) =>
  (await page.getByTestId(IDS.dialog).boundingBox())?.height;
const serverLines = [
  'SlideWorks draws the slides on its server. No deck is made.',
  'Your agent gives you a link to the pictures. Only you can open it.',
  'The slides, their images and the pictures are deleted after 24 hours, or at the next preview of this page.',
];
const computerLines = [
  'Your agent draws the slides on this computer. No deck is made.',
  `The pictures stay in slideworks-previews/${own.shortName} until the next preview of this page.`,
  'The first run can take several minutes, because your agent may have to download a browser.',
];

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

  for (const { title, serverPreviews, lines } of [
    {
      title: 'says this computer draws when the setting is off',
      serverPreviews: false,
      lines: computerLines,
    },
    {
      title: 'says the server draws when the setting is on',
      serverPreviews: true,
      lines: serverLines,
    },
  ]) {
    test(title, async ({ mount, page }) => {
      await stubs(page);
      const answer = await heldSetting(page, 200, serverPreviews);
      await mount(<PageEditorHarness />, at(own));
      await page.getByTestId(IDS.open).click();
      await expect(page.getByTestId(IDS.template)).toHaveValue('');
      await expect(notes(page)).toHaveText(['No deck is made.']);
      const before = await dialogHeight(page);

      await answer();
      await expect(notes(page)).toHaveText(lines);
      // Only the shown list describes the dialog.
      await expect(page.getByTestId(IDS.dialog)).toHaveAccessibleDescription(lines.join(' '));
      expect(await dialogHeight(page)).toBe(before);
    });
  }

  for (const serverPreviews of [false, true]) {
    test(`on a phone a 40-character name doesn't make the dialog jump, server draws: ${serverPreviews}`, async ({
      mount,
      page,
    }) => {
      const long = { ...own, shortName: 'quarterly-release-numbers-for-every-team' };
      expect(long.shortName).toHaveLength(40);
      await page.setViewportSize({ width: 360, height: 900 });
      await stubs(page, long);
      const answer = await heldSetting(page, 200, serverPreviews);
      await mount(<PageEditorHarness />, at(long));
      await page.getByTestId(IDS.open).click();
      await expect(page.getByTestId(IDS.template)).toHaveValue('');
      await expect(notes(page)).toHaveText(['No deck is made.']);
      await expect(page.getByTestId(IDS.dialog)).toHaveAccessibleDescription('No deck is made.');
      const before = await dialogHeight(page);

      await answer();
      await expect(notes(page)).toHaveCount(3);
      expect(await dialogHeight(page)).toBe(before);
    });
  }

  // Between a phone and a desktop the lines wrap less: no room may be left under them.
  test('with the setting off the list takes no more room than its lines', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await expect(notes(page)).toHaveText(computerLines);

    // Measured to the last line of text, not to its item: items stretch to fill a list that is too tall.
    const spare = await page
      .getByTestId(IDS.dialog)
      .getByRole('list')
      .evaluate((list) => {
        const text = document.createRange();
        text.selectNodeContents(list.lastElementChild!);
        return (
          list.parentElement!.getBoundingClientRect().bottom - text.getBoundingClientRect().bottom
        );
      });
    // Half the space between two lines, and no more.
    expect(spare).toBeLessThan(5);
  });

  test("promises nothing when the setting can't be read", async ({ mount, page }) => {
    await stubs(page);
    const answer = await heldSetting(page, 500);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await expect(notes(page)).toHaveText(['No deck is made.']);

    await answer();
    // The message is still there to copy, and still nothing is claimed about who draws.
    await expect(page.getByTestId(IDS.message)).toContainText(saved);
    await expect(notes(page)).toHaveText(['No deck is made.']);
  });

  test('screenshot: preview dialog', async ({ mount, page }) => {
    await stubs(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.template)).toHaveValue('');
    await expect(notes(page)).toHaveText(computerLines);
    await expect(page).toHaveScreenshot('page-preview-dialog.png');
  });

  test('screenshot: preview dialog when the server draws', async ({ mount, page }) => {
    await stubs(page);
    await page.route('**/api/preview-setting', (route) =>
      route.fulfill({ json: { serverPreviews: true } }),
    );
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.open).click();
    await expect(page.getByTestId(IDS.template)).toHaveValue('');
    await expect(notes(page)).toHaveText(serverLines);
    await expect(page).toHaveScreenshot('page-preview-dialog-server.png');
  });
});
