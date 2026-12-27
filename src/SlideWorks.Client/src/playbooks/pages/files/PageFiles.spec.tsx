import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { pageEditor } from '../../../test-support/fixtures/pages';
import { itemSharing, looks, profile } from '../../../test-support/fixtures/screens';
import { stubPageFilesApi } from '../../../test-support/stubPageFilesApi';
import { stubPagesApi, type PageRequest } from '../../../test-support/stubPagesApi';
import { PageEditorHarness } from '../editor/testing/PageEditorHarness';
import { PAGE_EDITOR_TEST_IDS as EDITOR } from '../editor/testIds';
import { PAGE_PREVIEW_TEST_IDS as PREVIEW } from '../preview/testIds';
import { PAGE_SHARE_TEST_IDS as SHARE } from '../sharing/testIds';
import { PAGES_TEST_IDS } from '../testIds';
import type { PageEditorView } from '../types';
import { PAGE_FILES_TEST_IDS as IDS } from './testIds';

const own: PageEditorView = { ...pageEditor, visibility: 'private' };
const [script, sheet] = own.files;
const theirs: PageEditorView = { ...own, canEdit: false, owner: 'Mira Okafor' };
const bare: PageEditorView = { ...own, files: [] };
const at = (view: PageEditorView) => ({ hooksConfig: { route: `/playbooks/pages/${view.id}` } });

const textFile = (name: string, text = 'a,b\n') => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(text),
});

const row = (page: Page, name: string) =>
  page.locator(`[data-testid="${IDS.row}"][data-name="${name}"]`);
const button = (page: Page, label: string) =>
  page.getByRole('button', { name: label, exact: true });
const save = (page: Page) => page.getByTestId(EDITOR.save);
const saves = (requests: PageRequest[]) => requests.filter((request) => request.call === 'save');
const names = (rows: Locator) =>
  rows.evaluateAll((all) => all.map((element) => element.getAttribute('data-name')));

async function replace(page: Page, name: string, file: ReturnType<typeof textFile>) {
  const chooser = page.waitForEvent('filechooser');
  await button(page, `Replace ${name}`).click();
  await (await chooser).setFiles(file);
}

const gate = () => {
  let open = () => {};
  const held = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { held, open: () => open() };
};

test.describe('page files', () => {
  test('Save waits for the upload, then sends the ids and the text once', async ({
    mount,
    page,
  }) => {
    const upload = gate();
    const requests = await stubPagesApi(page, {
      get: { json: own },
      save: { json: { ...own, revision: own.revision + 1 } },
    });
    await stubPageFilesApi(page, { uploads: [{ held: upload.held }] });
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.input).setInputFiles(textFile('services.csv'));

    await expect(row(page, 'services.csv')).toContainText('Uploading, ');
    await expect(row(page, 'services.csv').getByRole('progressbar')).toBeVisible();
    await expect(save(page)).toBeDisabled();
    await expect(page.getByTestId(IDS.waiting)).toHaveText('Waiting for the upload to finish');
    await page.getByTestId(EDITOR.name).press('Enter');
    expect(saves(requests)).toHaveLength(0);

    upload.open();
    await expect(row(page, 'services.csv')).toContainText(
      'New. Other people get it when you save.',
    );
    await page.getByLabel('Text', { exact: true }).fill('Run `services.csv`.');
    await expect(row(page, 'services.csv')).toContainText('Named in the text');
    await save(page).click();

    await expect.poll(() => saves(requests).length).toBe(1);
    expect(saves(requests)[0].body).toMatchObject({
      text: 'Run `services.csv`.',
      files: [script.id, sheet.id, 'pf_Upload1'],
    });
  });

  test('a save that leaves the files alone does not send them', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Other');
    await save(page).click();
    await expect.poll(() => saves(requests).length).toBe(1);
    expect(saves(requests)[0].body).not.toHaveProperty('files');
  });

  test('remove, replace and undo, and Save sends what is left', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, { get: { json: own } });
    const uploaded = await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('Text', { exact: true }).fill(`Read \`${sheet.name}\`.`);

    await button(page, `Remove ${sheet.name}`).click();
    await expect(row(page, sheet.name)).toContainText(
      'Removed when you save. The text still names it.',
    );
    await button(page, `Undo ${sheet.name}`).click();
    await expect(button(page, `Remove ${sheet.name}`)).toBeVisible();

    await button(page, `Remove ${sheet.name}`).click();
    await replace(page, script.name, textFile('picked-another-name.py'));
    // While it uploads the file has two rows; the first is the one that stays.
    await expect(row(page, script.name).first()).toContainText('Replaced. Other people get it');
    // The replacement keeps the file's name, so the text still points at it.
    expect(uploaded).toEqual([script.name]);
    await save(page).click();

    await expect.poll(() => saves(requests).length).toBe(1);
    expect(saves(requests)[0].body).toMatchObject({ files: ['pf_Upload1'] });
  });

  test('removing a file that was never saved leaves nothing to undo', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.input).setInputFiles(textFile('notes.txt'));
    await button(page, 'Remove notes.txt').click();
    await expect(row(page, 'notes.txt')).toHaveCount(0);
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  });

  test('leaving the page undoes the changes', async ({ mount, page }) => {
    const requests = await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    await button(page, `Remove ${sheet.name}`).click();
    await expect(page.getByTestId(EDITOR.header).getByText('Unsaved changes')).toBeVisible();
    await page.getByRole('link', { name: '← Pages' }).click();
    await page.getByTestId('leave-go').click();
    await expect(page.getByText('elsewhere')).toBeVisible();
    expect(saves(requests)).toHaveLength(0);
  });

  test('a file over 10 MB and a name already there are refused and never join', async ({
    mount,
    page,
  }) => {
    const requests = await stubPagesApi(page, { get: { json: own } });
    const uploaded = await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));
    const input = page.getByTestId(IDS.input);

    await input.setInputFiles({
      name: 'demo.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.alloc(12 * 1024 * 1024),
    });
    await expect(row(page, 'demo.mp4')).toContainText('It is 12.0 MB. A file can be up to 10 MB.');
    await input.setInputFiles(textFile(script.name.toUpperCase()));
    await expect(row(page, script.name.toUpperCase())).toContainText(
      'This page already has a file with that name. Use Replace on it, or rename yours.',
    );
    expect(uploaded).toEqual([]);

    await page.getByLabel('What it is for').fill('Other');
    await save(page).click();
    await expect.poll(() => saves(requests).length).toBe(1);
    expect(saves(requests)[0].body).not.toHaveProperty('files');
  });

  test('a file of exactly 10 MB is uploaded', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    const uploaded = await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.input).setInputFiles({
      name: 'exact.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.alloc(10 * 1024 * 1024),
    });
    // The browser takes a while to hand 10 MB to the stub.
    await expect.poll(() => uploaded, { timeout: 20_000 }).toEqual(['exact.bin']);
  });

  test('an 11th file is refused', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    const uploaded = await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));
    const nine = Array.from({ length: 9 }, (_, index) => textFile(`data-${index + 1}.csv`));
    await page.getByTestId(IDS.input).setInputFiles(nine);

    await expect(row(page, 'data-9.csv')).toContainText('A page holds at most 10 files.');
    await expect(page.getByTestId(IDS.add)).toBeDisabled();
    await expect(page.getByTestId(IDS.section)).toContainText(
      'A page can have 10 files. Remove one to add another.',
    );
    expect(uploaded).toHaveLength(8);
  });

  test('a failed upload can be tried again, a refusal shows as the server words it', async ({
    mount,
    page,
  }) => {
    const refusal = "That file name can't be used.";
    await stubPagesApi(page, { get: { json: own } });
    await stubPageFilesApi(page, {
      uploads: [
        'network-down',
        'stored',
        { status: 400, json: { error: 'file_name_invalid', field: 'files', message: refusal } },
      ],
    });
    await mount(<PageEditorHarness />, at(own));
    const input = page.getByTestId(IDS.input);
    await input.setInputFiles(textFile('colours.json'));
    await expect(row(page, 'colours.json')).toContainText('The upload stopped before it finished.');
    // A refused file does not hold Save back.
    await expect(save(page)).toBeEnabled();
    await button(page, 'Try again colours.json').click();
    await expect(row(page, 'colours.json')).toContainText('New. Other people get it');

    await input.setInputFiles(textFile('odd.txt'));
    await expect(row(page, 'odd.txt')).toContainText(refusal);
    await expect(button(page, 'Try again odd.txt')).toHaveCount(0);
    await button(page, 'Dismiss odd.txt').click();
    await expect(row(page, 'odd.txt')).toHaveCount(0);
  });

  test('Cancel drops a running upload', async ({ mount, page }) => {
    const upload = gate();
    await stubPagesApi(page, { get: { json: own } });
    await stubPageFilesApi(page, { uploads: [{ held: upload.held }] });
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(IDS.input).setInputFiles(textFile('slow.csv'));
    await button(page, 'Cancel slow.csv').click();
    upload.open();
    await expect(row(page, 'slow.csv')).toHaveCount(0);
    await expect(save(page)).toBeEnabled();
  });

  test('a save the server refuses over the files says so under them', async ({ mount, page }) => {
    const message = "That file isn't yours or is gone. Add it again.";
    await stubPagesApi(page, {
      get: { json: own },
      save: { status: 400, json: { error: 'file_unknown', field: 'files', message } },
    });
    await mount(<PageEditorHarness />, at(own));
    await button(page, `Remove ${sheet.name}`).click();
    await save(page).click();
    await expect(page.getByTestId(IDS.error)).toHaveText(message);
    await expect(page.getByRole('alert')).toHaveCount(1);
  });

  test('View shows the text, HTML and all, and Download saves the file', async ({
    mount,
    page,
  }) => {
    const html = '<img src=x onerror="document.title=1">\n<b>bold</b>\n';
    await stubPagesApi(page, { get: { json: own } });
    await stubPageFilesApi(page, { contents: { [script.id]: html, [sheet.id]: 'bytes' } });
    await mount(<PageEditorHarness />, at(own));

    // A file that isn't text has Download only.
    await expect(button(page, `View ${sheet.name}`)).toHaveCount(0);
    const saved = page.waitForEvent('download');
    await button(page, `Download ${sheet.name}`).click();
    expect((await saved).suggestedFilename()).toBe(sheet.name);

    await button(page, `View ${script.name}`).click();
    const dialog = page.getByTestId(IDS.dialog);
    await expect(page.getByTestId(IDS.contents)).toHaveText(html, { useInnerText: true });
    await expect(dialog.locator('img, b')).toHaveCount(0);
    await expect(dialog).toContainText(`2 lines · from the page ${own.name}`);
    await expect(dialog).toContainText(`Last changed ${script.changed}`);
    await expect(dialog).toContainText('SlideWorks shows this file as text and never runs it.');
    await page.getByTestId(IDS.close).click();
    await expect(dialog).toHaveCount(0);
  });

  test('a file that went away says who took it', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: theirs } });
    await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(theirs));
    await button(page, `View ${script.name}`).click();
    await expect(page.getByTestId(IDS.error)).toHaveText(
      `Couldn't open ${script.name}. Mira Okafor removed it or made the page private.`,
    );
    await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  });

  test("someone else's page is read only", async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: theirs } });
    await mount(<PageEditorHarness />, at(theirs));
    await expect(page.getByTestId(IDS.section)).toContainText(
      "These files are Mira Okafor's. An agent that runs a playbook with this page may run them on your laptop, so check them first.",
    );
    await expect(button(page, `View ${script.name}`)).toBeVisible();
    await expect(button(page, `Download ${script.name}`)).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Replace|Remove|Add to text)/ })).toHaveCount(
      0,
    );
    await expect(page.getByTestId(IDS.add)).toHaveCount(0);
    await expect(page.getByTestId(EDITOR.readOnlyBanner)).toContainText(
      'Your copy includes the files.',
    );
  });

  test('a page with no files shows a reader nothing, and its owner one button', async ({
    mount,
    page,
  }) => {
    await stubPagesApi(page, { get: [{ json: { ...theirs, files: [] } }, { json: bare }] });
    const component = await mount(<PageEditorHarness />, at(theirs));
    await expect(page.getByTestId(EDITOR.readOnlyBanner)).toBeVisible();
    await expect(page.getByTestId(IDS.section)).toHaveCount(0);
    await expect(page.getByText('Your copy includes the files.')).toHaveCount(0);
    await component.unmount();

    await mount(<PageEditorHarness />, at(bare));
    await expect(page.getByTestId(IDS.section)).toHaveText(
      '+ Add a fileA script or data file the text tells the agent to use.',
    );
  });

  test('Add to text puts the name in', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: { ...own, text: 'Run' } } });
    await mount(<PageEditorHarness />, at(own));
    await button(page, `Add to text ${script.name}`).click();
    await expect(page.getByLabel('Text', { exact: true })).toHaveValue(`Run \`${script.name}\``);
    await expect(row(page, script.name)).toContainText('Named in the text');
  });

  test('files can be added by keyboard and by drop', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    const uploaded = await stubPageFilesApi(page);
    await mount(<PageEditorHarness />, at(own));

    const chooser = page.waitForEvent('filechooser');
    await page.getByTestId(IDS.add).press('Enter');
    await (await chooser).setFiles(textFile('typed.txt'));
    await expect(row(page, 'typed.txt')).toContainText('New.');

    const transfer = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['x'], 'dropped.txt'));
      return data;
    });
    await page.getByTestId(IDS.section).dispatchEvent('drop', { dataTransfer: transfer });
    await expect(row(page, 'dropped.txt')).toContainText('New.');
    expect(uploaded).toEqual(['typed.txt', 'dropped.txt']);

    await button(page, `Remove ${sheet.name}`).press('Enter');
    await expect(button(page, `Undo ${sheet.name}`)).toBeFocused();
  });

  test('Load their version and Save mine over it cover the files', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, files: [sheet] };
    const conflict = { status: 409, json: { error: 'revision_stale', message: 'Changed.' } };
    const requests = await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: [conflict, { json: { ...fresh, revision: fresh.revision + 1 } }],
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await save(page).click();
    await page.getByTestId(EDITOR.saveMine).click();

    await expect.poll(() => saves(requests).length).toBe(2);
    // The files weren't touched here, but theirs differ: mine go back with the rest.
    expect(saves(requests)[1].body).toMatchObject({ files: [script.id, sheet.id] });
  });

  test('Save mine over it sends my files when only they differ from what I opened', async ({
    mount,
    page,
  }) => {
    const fresh = { ...own, revision: own.revision + 1, files: [] };
    const conflict = { status: 409, json: { error: 'revision_stale', message: 'Changed.' } };
    const requests = await stubPagesApi(page, {
      get: [{ json: { ...own, files: [] } }, { json: { ...fresh, files: [sheet] } }],
      save: [conflict, { json: { ...fresh, revision: fresh.revision + 1 } }],
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByLabel('What it is for').fill('Mine');
    await save(page).click();
    await page.getByTestId(EDITOR.saveMine).click();

    await expect.poll(() => saves(requests).length).toBe(2);
    // This page had no files when it was opened; theirs added one, and mine replaces it with none.
    expect(saves(requests)[1].body).toMatchObject({ files: [] });
  });

  test('Load their version shows their files', async ({ mount, page }) => {
    const fresh = { ...own, revision: own.revision + 1, files: [sheet] };
    await stubPagesApi(page, {
      get: [{ json: own }, { json: fresh }],
      save: { status: 409, json: { error: 'revision_stale', message: 'Changed.' } },
    });
    await mount(<PageEditorHarness />, at(own));
    await button(page, `Remove ${sheet.name}`).click();
    await save(page).click();
    await page.getByTestId(EDITOR.loadTheirs).click();
    await expect.poll(() => names(page.getByTestId(IDS.row))).toEqual([sheet.name]);
    await expect(button(page, `Remove ${sheet.name}`)).toBeVisible();
    await expect(page.getByText('Unsaved changes')).toHaveCount(0);
  });

  test('making a page with files public says what that hands out', async ({ mount, page }) => {
    await stubPagesApi(page, {
      get: { json: own },
      getSharing: { json: { ...itemSharing, level: 'private', everyone: null, privatePages: [] } },
      putSharing: {
        json: { applied: false, othersLosing: 0, playbooksMadePrivate: [], sharing: itemSharing },
      },
    });
    await mount(<PageEditorHarness />, at(own));
    await page.getByTestId(SHARE.open).click();
    await page.getByTestId('sharing-level-public').getByRole('radio').check();
    await page.getByTestId('sharing-save').click();
    await expect(page.getByTestId(PAGES_TEST_IDS.visibilityDialog)).toContainText(
      `It brings 2 files: ${script.name} and ${sheet.name}. Other people can download them, and their agents may run them. Check them for passwords and keys first.`,
    );
  });

  test('the preview says unsaved files are left out', async ({ mount, page }) => {
    await page.route('**/api/looks', (route) => route.fulfill({ json: looks }));
    await page.route('**/api/me/profile', (route) => route.fulfill({ json: profile }));
    await page.route('**/api/preview-setting', (route) =>
      route.fulfill({ json: { serverPreviews: false } }),
    );
    await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    const line = page.getByTestId(PREVIEW.unsavedFiles);
    await page.getByTestId(PREVIEW.open).click();
    await expect(page.getByTestId(PREVIEW.dialog)).toBeVisible();
    await expect(line).toHaveCount(0);
    await page.getByTestId(PREVIEW.close).click();

    await button(page, `Remove ${sheet.name}`).click();
    await page.getByTestId(PREVIEW.open).click();
    await expect(line).toHaveText("Files you haven't saved aren't part of the preview.");
  });

  test('screenshot: page files', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    await mount(<PageEditorHarness />, at(own));
    await expect(page.getByTestId(IDS.section)).toHaveScreenshot('page-files.png');
  });

  test('screenshot: page file view', async ({ mount, page }) => {
    await stubPagesApi(page, { get: { json: own } });
    await stubPageFilesApi(page, {
      contents: { [script.id]: 'import sys\n\nfor name in sys.argv[1:]:\n    print(name)\n' },
    });
    await mount(<PageEditorHarness />, at(own));
    await button(page, `View ${script.name}`).click();
    await expect(page.getByTestId(IDS.dialog)).toHaveScreenshot('page-file-view.png');
  });
});

test.describe('page files during a save', () => {
  const drop = async (page: Page, name: string) => {
    const transfer = await page.evaluateHandle((file) => {
      const data = new DataTransfer();
      data.items.add(new File(['x'], file));
      return data;
    }, name);
    await page.getByTestId(IDS.section).dispatchEvent('dragover', { dataTransfer: transfer });
    await page.getByTestId(IDS.section).dispatchEvent('drop', { dataTransfer: transfer });
  };
  const controls = (page: Page, name: string) => [
    page.getByTestId(IDS.add),
    button(page, `Replace ${name}`),
    button(page, `Remove ${name}`),
  ];

  for (const isNew of [false, true]) {
    test(`PageFiles_While${isNew ? 'ANewPageIsCreated' : 'ASaveRuns'}_ShouldNotLetTheFilesChange`, async ({
      mount,
      page,
    }) => {
      const picked = {
        id: 'pf_Upload1',
        name: 'picked.csv',
        bytes: 4,
        isText: true,
        sha256: '0'.repeat(64),
        changed: 'just now, Sam Rivera via the web',
      };
      const after = {
        ...own,
        revision: own.revision + 1,
        files: [...(isNew ? [] : own.files), picked],
      };
      await stubPagesApi(page, { get: { json: isNew ? after : own } });
      const uploaded = await stubPageFilesApi(page);
      const write = gate();
      await page.route(/\/api\/pages(\/[^/]+)?$/, async (route) => {
        if (!['POST', 'PUT'].includes(route.request().method())) return route.fallback();
        await write.held;
        await route.fulfill({ status: isNew ? 201 : 200, json: after });
      });
      await mount(<PageEditorHarness />, at(isNew ? { ...own, id: 'new' } : own));
      if (isNew) {
        await page.getByLabel('Name', { exact: true }).fill(own.name);
        await page.getByLabel('What it is for').fill(own.purpose);
        await page.getByLabel('Text', { exact: true }).fill(own.text);
      }
      await page.getByTestId(IDS.input).setInputFiles(textFile('picked.csv'));
      await expect(row(page, 'picked.csv')).toContainText('New.');
      await save(page).click();
      await expect(save(page)).toHaveText('Saving…');

      for (const control of controls(page, 'picked.csv')) await expect(control).toBeDisabled();
      await expect(page.getByTestId(IDS.input)).toBeDisabled();
      await expect(page.getByTestId(IDS.replaceInput)).toBeDisabled();
      await drop(page, 'dropped.txt');
      await expect(row(page, 'dropped.txt')).toHaveCount(0);
      expect(uploaded).toEqual(['picked.csv']);

      write.open();
      await expect(save(page)).toHaveText('Save');
      for (const control of controls(page, 'picked.csv')) await expect(control).toBeEnabled();
      await drop(page, 'dropped.txt');
      await expect(row(page, 'dropped.txt')).toContainText('New.');
    });
  }

  for (const saved of [true, false]) {
    test(`PageFiles_WhenASaveTurnsOffTheControlInUse_ShouldGiveTheFocusBack after ${saved ? 'a save' : 'a refusal'}`, async ({
      mount,
      page,
    }) => {
      await stubPagesApi(page, { get: { json: own } });
      const write = gate();
      await page.route(/\/api\/pages\/[^/]+$/, async (route) => {
        if (route.request().method() !== 'PUT') return route.fallback();
        await write.held;
        await route.fulfill(
          saved
            ? { status: 200, json: { ...own, purpose: 'Other', revision: own.revision + 1 } }
            : { status: 400, json: { error: 'invalid', message: 'Not saved.' } },
        );
      });
      await mount(<PageEditorHarness />, at(own));
      await page.getByLabel('What it is for').fill('Other');
      const inUse = button(page, `Remove ${sheet.name}`);
      await inUse.focus();
      // As a tap on Save does where a tapped button does not take the focus.
      await page.getByTestId(EDITOR.form).evaluate((form: HTMLFormElement) => form.requestSubmit());
      await expect(inUse).toBeDisabled();
      // The browser has dropped the focus by the time the answer comes.
      await expect(page.locator('body')).toBeFocused();

      write.open();

      await expect(inUse).toBeFocused();
    });
  }
});
