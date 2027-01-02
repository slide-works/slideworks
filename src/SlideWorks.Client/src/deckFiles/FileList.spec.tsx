import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DeckFilesHarness } from '../test-support/DeckFilesHarness';
import { PHONE, SMALL_PHONE, expectDialogFits, fontsLoaded } from '../test-support/phone';
import { expectThemeBar } from '../test-support/uploadBar';
import { settle } from '../test-support/gate';
import { sampleDeckFiles, stubDeckFilesPage } from '../test-support/stubDeckFilesPage';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';

const FOLDER = "Folders can't be added. Add the files, or a ZIP of the folder.";
const FULL = 'This deck has 20 files, which is the most it can hold. Remove one first.';
const TAKEN = 'exercise-3-empathy.pdf';
const QUESTION = `This deck already has ${TAKEN}. Replacing it keeps its slide and its earlier versions.`;

const file = (name: string) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from('sample'),
});
const choose = (page: Page, ...names: string[]) =>
  page.getByTestId(IDS.input).setInputFiles(names.map(file));
const release = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('harness:release')));

const open = (page: Page) => page.getByTestId(IDS.button).click();
const rows = (page: Page) => page.getByTestId(IDS.row);
const uploads = (page: Page) => page.getByTestId(IDS.upload);
const add = (page: Page) => page.getByTestId(IDS.add);
const dropArea = (page: Page) => page.getByTestId(IDS.dropArea);
const posts = (writes: string[]) => writes.filter((write) => write.startsWith('POST'));

const dragged = (page: Page, names: string[]) =>
  page.evaluateHandle((names) => {
    const data = new DataTransfer();
    for (const name of names) data.items.add(new File(['sample'], name));
    return data;
  }, names);
// Over the window's header, which is outside the list: the whole window takes a drop.
const drag = async (page: Page, type: string, data: Awaited<ReturnType<typeof dragged>>) =>
  page.getByTestId(IDS.title).dispatchEvent(type, { dataTransfer: data });

test('FileList_ShouldShowTheCountAndEachFile', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  await expect(page.getByTestId(IDS.count)).toHaveText('6 of 20 files');
  await expect(add(page)).toBeEnabled();
  await expect(rows(page)).toHaveCount(6);
  await expect(page.getByTestId(IDS.rowMeta).nth(0)).toHaveText('Slides 2, 3 · 1.2 MB');
  await expect(page.getByTestId(IDS.rowMeta).nth(1)).toHaveText('Slide 3 · 1.2 MB');
  await expect(page.getByTestId(IDS.rowMeta).nth(2)).toHaveText('No slide · 1.2 MB');
  await expect(page.getByTestId(IDS.rowKind).nth(0)).toHaveText('PDF');
  // A press away from the name still opens the file.
  await page.getByTestId(IDS.rowKind).nth(2).click({ force: true });
  await expect(page.getByTestId(IDS.detail).getByTestId(IDS.name)).toHaveText('reading-list.pdf');
});

test('FileList_WithNoFiles_ShouldSayWhatToKeepHereAndTakeADrop', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 0 });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  const empty = page.getByTestId(IDS.empty);
  await expect(empty).toContainText('Keep handouts, worksheets and sources with this deck.');
  await expect(empty.getByTestId(IDS.add)).toBeVisible();
  await expect(page.getByTestId(IDS.count)).toHaveCount(0);

  const data = await dragged(page, ['notes.pdf']);
  await drag(page, 'dragenter', data);
  await expect(dropArea(page)).toBeVisible();
  await drag(page, 'drop', data);

  await expect(dropArea(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(1);
});

test('Drop_OfThreeFilesAndAFolder_ShouldSendTheFilesAndRefuseTheFolder', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  // A made DataTransfer has no folders: the one named photos says it is one.
  await page.evaluate(() => {
    DataTransferItem.prototype.webkitGetAsEntry = function (this: DataTransferItem) {
      return { isDirectory: this.getAsFile()?.name === 'photos' } as FileSystemEntry;
    };
  });

  await drag(page, 'drop', await dragged(page, ['a.pdf', 'photos', 'b.pdf', 'c.pdf']));

  await expect(rows(page)).toHaveCount(9);
  expect(posts(scene.api.writes)).toHaveLength(3);
  await expect(uploads(page)).toHaveCount(1);
  await expect(uploads(page)).toHaveAttribute('data-state', 'refused');
  await expect(page.getByTestId(IDS.uploadName)).toHaveText('photos');
  await expect(page.getByTestId(IDS.uploadMessage)).toHaveText(FOLDER);

  await page.getByTestId(IDS.uploadDismiss).click();

  await expect(uploads(page)).toHaveCount(0);
  await expect(add(page)).toBeFocused();
});

test('DropArea_ForDraggedText_ShouldNotShow', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  const files = await dragged(page, ['notes.pdf']);
  await drag(page, 'dragenter', files);
  await expect(dropArea(page)).toBeVisible();
  await drag(page, 'dragleave', files);
  await expect(dropArea(page)).toHaveCount(0);

  const text = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.setData('text/plain', 'some words');
    return data;
  });
  await drag(page, 'dragenter', text);
  await drag(page, 'dragover', text);

  await expect(dropArea(page)).toHaveCount(0);
});

test('Drop_OnOneFilesFace_ShouldAddNothingAndKeepThePage', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(page.getByTestId(IDS.name)).toBeVisible();

  const data = await dragged(page, ['notes.pdf']);
  // False when the default, which opens the file in place of the page, was stopped.
  const defaulted = await page
    .getByTestId(IDS.title)
    .evaluate(
      (element, data) =>
        element.dispatchEvent(
          new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
        ),
      data,
    );

  expect(defaulted).toBe(false);
  await expect(dropArea(page)).toHaveCount(0);
  await page.getByTestId(IDS.back).click();
  await expect(rows(page)).toHaveCount(6);
  expect(scene.api.writes).toEqual([]);
});

test('Upload_WhileSending_ShouldShowProgressAndSayWhenItIsIn', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await open(page);

  await choose(page, 'notes.pdf');

  await expect(page.getByTestId(IDS.uploadProgress)).toHaveText('Uploading, 62% of 6 B');
  const bar = page.getByRole('progressbar', { name: 'Uploading notes.pdf' });
  await expect(bar).toHaveAttribute('aria-valuenow', '62');
  await expectThemeBar(bar, 0.62);
  const said = page.getByTestId(IDS.finished);
  await expect(said).toHaveText('');
  // The focused Cancel goes with the row once the file is in.
  await page.getByTestId(IDS.uploadCancel).focus();
  await release(page);
  await expect(said).toHaveText('notes.pdf is uploaded.');
  await expect(uploads(page)).toHaveCount(0);
  await expect(add(page)).toBeFocused();
});

test('Upload_ThatTurnsIntoTheQuestion_ShouldKeepTheFocusInItsRow', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await open(page);
  await choose(page, 'notes.pdf');
  await page.getByTestId(IDS.uploadCancel).focus();
  // Someone else adds that name meanwhile, so the server refuses this one.
  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files?name=notes.pdf`, { method: 'POST', body: 'theirs' }),
    scene.deckId,
  );

  await release(page);

  await expect(page.getByTestId(IDS.uploadReplace)).toBeVisible();
  await expect(uploads(page)).toBeFocused();
});

test('FileList_WithNoFilesAndARefusedOne_ShouldStillSayWhatToKeepHere', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 0, answers: ['file_too_large'] });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  await choose(page, 'video.mp4');

  await expect(page.getByTestId(IDS.uploadMessage)).toBeVisible();
  await expect(page.getByTestId(IDS.empty)).toContainText(
    'Keep handouts, worksheets and sources with this deck.',
  );
  await expect(page.getByTestId(IDS.count)).toHaveCount(0);
});

test('FileList_At20Files_ShouldInviteOnlyAReplacement', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  const data = await dragged(page, ['notes.pdf']);

  await drag(page, 'dragenter', data);

  await expect(dropArea(page)).toHaveText('Drop a file with the same name to replace one.');
  await expect(page.getByTestId(IDS.list)).toContainText(
    'Or drop a file with the same name here to replace one.',
  );
  await expect(page.getByTestId(IDS.list)).not.toContainText('drop files anywhere');
});

test('FileDetail_ShiftTabOnTheHeading_ShouldGoToBack', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  await page.getByTestId(IDS.rowOpen).first().click();
  const title = page.getByTestId(IDS.title);
  await expect(title).toBeFocused();
  await expect(title).toHaveText('exercise-4-business-model.pdf');
  await expect(page.getByTestId(IDS.dialog)).toHaveAccessibleName('exercise-4-business-model.pdf');

  await page.keyboard.press('Shift+Tab');

  await expect(page.getByTestId(IDS.back)).toBeFocused();
});

test('Upload_OnCancel_ShouldGoAndLeaveFocusOnAddFiles', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 0 });
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await open(page);
  await choose(page, 'notes.pdf');
  await expect(uploads(page)).toHaveCount(1);

  await page.getByTestId(IDS.uploadCancel).click();

  await expect(uploads(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.empty)).toBeVisible();
  await expect(add(page)).toBeFocused();
});

test('Upload_WhenTheServerRefusesIt_ShouldShowTheSentenceAndDismiss', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['file_too_large'] });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  await choose(page, 'video.mp4');

  await expect(page.getByTestId(IDS.uploadMessage)).toHaveText(
    'That file is over 50 MB. Link to it from a slide instead.',
  );
  await page.getByTestId(IDS.uploadDismiss).click();
  await expect(uploads(page)).toHaveCount(0);
});

const ask = async (page: Page) => {
  const scene = await stubDeckFilesPage(page);
  return {
    scene,
    async open() {
      await open(page);
      await choose(page, TAKEN);
      await expect(page.getByTestId(IDS.uploadMessage)).toHaveText(QUESTION);
      await expect(uploads(page)).toContainText('Replace the file?');
    },
  };
};
const versions = async (page: Page, name: string) => {
  await page.getByTestId(IDS.rowOpen).filter({ hasText: name }).click();
  await expect(page.getByTestId(IDS.name)).toHaveText(name);
  return page.getByTestId(IDS.version);
};

test('SameName_OnReplace_ShouldSendANewVersionOfThatFile', async ({ mount, page }) => {
  const { scene, open: start } = await ask(page);
  await mount(<DeckFilesHarness />, scene.route);
  await start();

  await page.getByTestId(IDS.uploadReplace).click();

  await expect(uploads(page)).toHaveCount(0);
  await expect(add(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(6);
  expect(posts(scene.api.writes)).toEqual(['POST /df_Sample2/versions']);
  await expect(await versions(page, TAKEN)).toHaveCount(2);
});

test('SameName_OnKeepBoth_ShouldAddASecondFile', async ({ mount, page }) => {
  const { scene, open: start } = await ask(page);
  await mount(<DeckFilesHarness />, scene.route);
  await start();

  await page.getByTestId(IDS.uploadKeepBoth).click();

  await expect(uploads(page)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(7);
  // The new one has no slide, so it goes after the files that have one.
  await expect(page.getByTestId(IDS.rowName).filter({ hasText: 'empathy' })).toHaveText([
    TAKEN,
    'exercise-3-empathy (2).pdf',
  ]);
  await expect(await versions(page, TAKEN)).toHaveCount(1);
});

test('SameName_OnCancel_ShouldSendNothing', async ({ mount, page }) => {
  const { scene, open: start } = await ask(page);
  await mount(<DeckFilesHarness />, scene.route);
  await start();

  await uploads(page).getByTestId(IDS.uploadCancel).click();

  await expect(uploads(page)).toHaveCount(0);
  await expect(add(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(6);
  expect(scene.api.writes).toEqual([]);
});

test('SameName_ASecondWhileTheFirstAsks_ShouldBeAnsweredOnItsOwn', async ({ mount, page }) => {
  const { scene, open: start } = await ask(page);
  await mount(<DeckFilesHarness />, scene.route);
  await start();

  await choose(page, 'reading-list.pdf');

  await expect(uploads(page)).toHaveCount(2);
  await expect(page.getByTestId(IDS.uploadReplace)).toHaveCount(2);
  await uploads(page).nth(1).getByTestId(IDS.uploadReplace).click();
  await expect(uploads(page)).toHaveCount(1);
  await expect(page.getByTestId(IDS.uploadMessage)).toHaveText(QUESTION);
  expect(posts(scene.api.writes)).toEqual(['POST /df_Sample3/versions']);
});

test('FileList_At20Files_ShouldTurnAddFilesOffAndSayWhy', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  await expect(page.getByTestId(IDS.count)).toHaveText('20 of 20 files');
  await expect(add(page)).toBeDisabled();
  await expect(add(page)).toHaveAccessibleDescription(FULL);
  await expect(page.getByTestId(IDS.full)).toHaveText(FULL);
});

for (const from of ['Add files', 'its upload’s Cancel']) {
  test(`TwentiethFile_WithFocusOn ${from}, ShouldKeepTheFocusInTheWindow`, async ({
    mount,
    page,
  }) => {
    const scene = await stubDeckFilesPage(page, { files: 19 });
    await mount(<DeckFilesHarness holdAt={62} />, scene.route);
    await open(page);
    let choosers = 0;
    page.on('filechooser', () => (choosers += 1));
    await add(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => choosers).toBe(1);
    await choose(page, 'notes.pdf');
    if (from !== 'Add files') await page.getByTestId(IDS.uploadCancel).focus();

    await release(page);

    await expect(page.getByTestId(IDS.count)).toHaveText('20 of 20 files');
    await expect(uploads(page)).toHaveCount(0);
    await expect(add(page)).toBeDisabled();
    await expect(add(page)).toBeFocused();
    // Off: a press opens no file chooser.
    await page.keyboard.press('Enter');
    await settle(page);
    expect(choosers).toBe(1);
  });
}

const removeFirst = async (page: Page) => {
  await page.getByTestId(IDS.rowOpen).first().click();
  await page.getByTestId(IDS.remove).click();
  await expect(page.getByTestId(IDS.removed)).toContainText(
    'exercise-4-business-model.pdf was removed.',
  );
};

test('Remove_ShouldFocusUndoWhichBringsTheFileBack', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);

  await removeFirst(page);

  await expect(page.getByTestId(IDS.undo)).toBeFocused();
  await expect(rows(page)).toHaveCount(5);
  await page.getByTestId(IDS.undo).click();
  await expect(page.getByTestId(IDS.removed)).toHaveCount(0);
  await expect(rows(page)).toHaveCount(6);
  await expect(page.getByTestId(IDS.rowOpen).first()).toBeFocused();
});

test('Removed_AfterAVisitToAnotherFile_ShouldLeaveFocusOnTheHeading', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  await removeFirst(page);
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(page.getByTestId(IDS.name)).toBeVisible();

  await page.getByTestId(IDS.back).click();

  await expect(page.getByTestId(IDS.undo)).toBeVisible();
  await expect(page.getByTestId(IDS.title)).toBeFocused();
});

test('Row_WhenAnotherPersonRemovesItsFile_ShouldGoAndLeaveFocusOnAddFiles', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await expect.poll(scene.reads).toBe(2);
  await open(page);
  await page.getByTestId(IDS.rowOpen).first().focus();

  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files/df_Sample1`, { method: 'DELETE' }),
    scene.deckId,
  );
  scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });

  await expect(rows(page)).toHaveCount(5);
  await expect(add(page)).toBeFocused();
});

const LONG = `${'a'.repeat(116)}.pdf`;

for (const [name, phone] of Object.entries({ 320: SMALL_PHONE, 360: PHONE })) {
  test.describe(`at ${name} px with 200% text`, () => {
    test.use(phone);

    test('FilesWindow_Header_ShouldKeepCloseOffTheTitleOnBothFaces', async ({ mount, page }) => {
      const scene = await stubDeckFilesPage(page);
      await mount(<DeckFilesHarness />, scene.route);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await fontsLoaded(page);
      await open(page);

      const apart = async () => {
        const title = (await page.getByTestId(IDS.title).boundingBox())!;
        for (const id of [IDS.close, IDS.back]) {
          if ((await page.getByTestId(id).count()) === 0) continue;
          const button = (await page.getByTestId(id).boundingBox())!;
          const clear =
            title.x + title.width <= button.x ||
            button.x + button.width <= title.x ||
            title.y + title.height <= button.y ||
            button.y + button.height <= title.y;
          expect(clear, JSON.stringify({ id, title, button })).toBe(true);
        }
        // The word is whole, not squeezed under what is beside it.
        expect(
          await page
            .getByTestId(IDS.title)
            .evaluate((element) => element.scrollWidth - element.clientWidth),
        ).toBeLessThanOrEqual(0);
      };
      await expect(page.getByTestId(IDS.list)).toBeVisible();
      await apart();
      await page.getByTestId(IDS.rowOpen).first().click();
      await expect(page.getByTestId(IDS.back)).toBeVisible();
      await apart();
      // The two buttons share a line, so the header leaves room for the file.
      const back = (await page.getByTestId(IDS.back).boundingBox())!;
      const close = (await page.getByTestId(IDS.close).boundingBox())!;
      expect(close.y).toBeCloseTo(back.y, 0);
    });

    test('FileDetail_WithALongName_ShouldHeadTheWindowAndShowItWhole', async ({ mount, page }) => {
      const scene = await stubDeckFilesPage(page);
      Object.assign(scene.api.view().items[0]!, { name: LONG });
      await mount(<DeckFilesHarness />, scene.route);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await fontsLoaded(page);
      await open(page);
      await page.getByTestId(IDS.rowOpen).first().click();

      const title = page.getByTestId(IDS.title);
      await expect(title).toHaveText(LONG);
      // The header stays pinned, so it keeps under half of the window.
      const heading = (await title.boundingBox())!;
      expect(heading.y + heading.height).toBeLessThan(page.viewportSize()!.height / 2);
      const whole = page.getByTestId(IDS.name);
      await expect(whole).toHaveText(LONG);
      const box = (await whole.boundingBox())!;
      expect(box.width).toBeGreaterThan(100);
      expect(box.y).toBeGreaterThan(heading.y + heading.height);
      await expectDialogFits(page.getByTestId(IDS.dialog), page.getByTestId(IDS.close));
    });

    test('FileList_WithLongNamesAnd20Files_ShouldFit', async ({ mount, page }) => {
      const scene = await stubDeckFilesPage(page, { files: 19 });
      scene.others.push({ ...sampleDeckFiles(1)[0], id: 'df_Long', name: LONG });
      await mount(<DeckFilesHarness />, scene.route);
      await page.addStyleTag({ content: 'html { font-size: 200% }' });
      await fontsLoaded(page);
      await open(page);
      await expect(rows(page)).toHaveCount(20);
      await choose(page, LONG);
      await expect(page.getByTestId(IDS.uploadReplace)).toBeVisible();

      await expectDialogFits(page.getByTestId(IDS.dialog), page.getByTestId(IDS.close));
    });
  });
}

test('screenshot: files window with an upload, a question and a refusal', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 1100, height: 1000 });
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await open(page);
  await page.evaluate(() => {
    DataTransferItem.prototype.webkitGetAsEntry = function (this: DataTransferItem) {
      return { isDirectory: this.getAsFile()?.name === 'photos' } as FileSystemEntry;
    };
  });
  await drag(page, 'drop', await dragged(page, ['photos', 'workshop-notes.pdf', TAKEN]));
  await expect(page.getByTestId(IDS.uploadProgress)).toHaveText('Uploading, 62% of 6 B');
  await expect(page.getByTestId(IDS.uploadReplace)).toBeVisible();
  await expect(page.getByTestId(IDS.uploadDismiss)).toBeVisible();
  await fontsLoaded(page);

  await expect(page).toHaveScreenshot('deck-files-list.png');
});

// The second click of a double click lands on what moved under the pointer. With a full list the window keeps its
// height as a row goes, so the rows below move up by a row.

// A press, then the second press of a double click, sent once the answer to the first has moved another button under
// the pointer: dblclick sends both before any answer.
async function pressAgainAfter(page: Page, button: string, moved: () => Promise<void>) {
  const pressed = page.getByTestId(button).first();
  await pressed.scrollIntoViewIfNeeded();
  const box = (await pressed.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await moved();
  const under = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.dataset.testid,
    [x, y],
  );
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  return under;
}

test('DoubleClick_OnCancel_ShouldLeaveTheNextUpload', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await open(page);
  await choose(page, 'one.pdf', 'two.pdf');
  await expect(uploads(page)).toHaveCount(2);

  await page.getByTestId(IDS.uploadCancel).first().dblclick();

  await expect(uploads(page)).toHaveCount(1);
  await settle(page);
  await expect(page.getByTestId(IDS.uploadName)).toHaveText('two.pdf');
});

test('DoubleClick_OnReplace_ShouldLeaveTheNextQuestion', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  await choose(page, TAKEN, 'reading-list.pdf');
  await expect(page.getByTestId(IDS.uploadReplace)).toHaveCount(2);

  const under = await pressAgainAfter(page, IDS.uploadReplace, () =>
    expect(uploads(page)).toHaveCount(1),
  );

  // The next question's Replace was there to take it.
  expect(under).toBe(IDS.uploadReplace);
  await settle(page);
  await expect(page.getByTestId(IDS.uploadName)).toHaveText('reading-list.pdf');
  expect(posts(scene.api.writes)).toEqual(['POST /df_Sample2/versions']);
});

test('DoubleClick_OnUndo_ShouldNotOpenTheFileChooser', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 19 });
  await mount(<DeckFilesHarness />, scene.route);
  let choosers = 0;
  page.on('filechooser', () => (choosers += 1));
  await open(page);
  // The count sees a chooser that opens.
  await add(page).click();
  await expect.poll(() => choosers).toBe(1);
  await page.getByTestId(IDS.rowOpen).first().click();
  await page.getByTestId(IDS.remove).click();
  await expect(rows(page)).toHaveCount(18);

  const under = await pressAgainAfter(page, IDS.undo, () => expect(rows(page)).toHaveCount(19));

  // Add files was there to take it.
  expect(under).toBe(IDS.add);
  await settle(page);
  expect(choosers).toBe(1);
});

test('DoubleClick_OnTheHeadersButtonOnAPhone_ShouldStayOnTheList', async ({ mount, page }) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);

  await page.getByTestId(IDS.button).dblclick();

  await expect(rows(page)).toHaveCount(6);
  await settle(page);
  await expect(page.getByTestId(IDS.detail)).toHaveCount(0);
});

test('Dismiss_PressedThreeTimesInOnePlace_ShouldClearThreeRefusals', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, {
    files: 20,
    answers: ['file_too_large', 'file_too_large', 'file_too_large'],
  });
  await mount(<DeckFilesHarness />, scene.route);
  await open(page);
  await choose(page, 'one.pdf', 'two.pdf', 'three.pdf');
  await expect(page.getByTestId(IDS.uploadDismiss)).toHaveCount(3);

  await page.getByTestId(IDS.uploadDismiss).first().click({ clickCount: 3 });

  await expect(uploads(page)).toHaveCount(0);
});
