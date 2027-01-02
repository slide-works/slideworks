import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DeckFilesHarness } from '../test-support/DeckFilesHarness';
import { deckPage } from '../test-support/fixtures/screens';
import { settle } from '../test-support/gate';
import { SMALL_PHONE, expectNoSidewaysScroll, expectTouchSize } from '../test-support/phone';
import { sampleDeckFiles, stubDeckFilesPage } from '../test-support/stubDeckFilesPage';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';

type Scene = Awaited<ReturnType<typeof stubDeckFilesPage>>;

// sampleDeckFiles: the first goes with slides 2 and 3, the second with slide 3, the rest with none.
const FIRST = 'exercise-4-business-model.pdf';
const SECOND = 'exercise-3-empathy.pdf';
const NONE = 'No files for this slide yet.';

const section = (page: Page) => page.getByTestId(IDS.section);
const part = (page: Page, id: string) => section(page).getByTestId(id);
const title = (page: Page) => page.getByTestId('slide-dialog-title');
// The section's one status line.
const status = (page: Page) => section(page).locator('p[role="status"]');
const release = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('harness:release')));
// The deck is joined and read again for the join: only now does a pushed event arrive.
const joined = (scene: Scene) => expect.poll(scene.reads).toBe(2);
const pushed = (scene: Scene) => scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });

const choose = (page: Page, ...names: string[]) =>
  part(page, IDS.sectionInput).setInputFiles(
    (names.length === 0 ? ['notes.pdf'] : names).map((name) => ({
      name,
      mimeType: 'application/pdf',
      buffer: Buffer.from('sample'),
    })),
  );

async function openSlide(page: Page, number: number) {
  await page.locator(`[data-testid="deck-thumb"][data-slide="${number}"]`).click();
  await expect(title(page)).toContainText(`Slide ${number}`);
}

// The slides a file goes with, by number, as the server has them.
const slidesOf = (scene: Scene, name: string) =>
  scene.api
    .view()
    .items.find((file) => file.name === name)
    ?.slides.map((slide) => slide.number);

test('SlideFiles_WithNoFiles_ShouldSaySo', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 0 });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);

  await expect(part(page, IDS.sectionEmpty)).toHaveText(NONE);
  await expect(part(page, IDS.sectionRow)).toHaveCount(0);
  await part(page, IDS.sectionUse).click();
  await expect(part(page, IDS.sectionAllUsed)).toHaveText('This deck has no files yet.');
  await expect(status(page)).toHaveText('This deck has no files yet.');
});

test('SlideFiles_WithFiles_ShouldShowEachNameSizeAndNote', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  scene.others.push({
    ...sampleDeckFiles(1)[0],
    id: 'df_Noted',
    name: 'noted.pdf',
    size: '640 KB',
    note: 'One set per table.',
  });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);

  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST, SECOND, 'noted.pdf']);
  await expect(part(page, IDS.sectionMeta)).toHaveText([
    '1.2 MB',
    '1.2 MB',
    '640 KB · One set per table.',
  ]);
  await expect(part(page, IDS.sectionEmpty)).toHaveCount(0);
});

test('SlideFiles_WhenARowIsPressedBesideItsName_ShouldOpenTheFileAndComeBackToIt', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);

  // The size, which is under the name's button.
  await part(page, IDS.sectionMeta).nth(1).scrollIntoViewIfNeeded();
  const box = (await part(page, IDS.sectionMeta).nth(1).boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + box.height / 2);

  await expect(page.getByTestId(IDS.detail).getByTestId(IDS.name)).toHaveText(SECOND);
  await page.getByTestId(IDS.close).click();
  await expect(part(page, IDS.sectionOpen).nth(1)).toBeFocused();
  await expect(title(page)).toContainText('Slide 3');
});

test('AddAFile_ShouldLinkItToThisSlideAndNoOther', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await expect(part(page, IDS.sectionEmpty)).toBeVisible();

  const picker = page.waitForEvent('filechooser');
  await part(page, IDS.sectionAdd).click();
  await (
    await picker
  ).setFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('sample') });

  await expect(part(page, IDS.sectionOpen)).toHaveText(['notes.pdf']);
  expect(slidesOf(scene, 'notes.pdf')).toEqual([1]);
  expect(scene.api.writes).toHaveLength(1);
});

test('UseOneFromThisDeck_ShouldOfferTheOthersAndKeepThePickedFilesSlides', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  const use = part(page, IDS.sectionUse);

  await use.click();

  const choices = part(page, IDS.sectionChoice);
  await expect(choices).toHaveCount(6);
  await expect(choices.nth(0)).toContainText(`${FIRST}Slides 2, 3`);
  await expect(choices.nth(1)).toContainText(`${SECOND}Slide 3`);
  await expect(choices.nth(2)).toContainText('reading-list.pdfNo slide');
  await expect(choices.first()).toBeFocused();

  await choices.first().click();

  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST]);
  expect(slidesOf(scene, FIRST)).toEqual([1, 2, 3]);
  await expect(status(page)).toHaveText(`${FIRST} goes with this slide now.`);
  await expect(choices).toHaveCount(0);
  await expect(use).toBeFocused();
});

test('UseOneFromThisDeck_WhenEveryFileGoesWithTheSlide_ShouldSaySo', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 2 });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);
  await expect(part(page, IDS.sectionOpen)).toHaveCount(2);

  await part(page, IDS.sectionUse).click();

  await expect(part(page, IDS.sectionAllUsed)).toHaveText(
    'Every file already goes with this slide.',
  );
  await expect(status(page)).toHaveText('Every file already goes with this slide.');
  await expect(part(page, IDS.sectionChoice)).toHaveCount(0);
});

test('UseOneFromThisDeck_WhenTheLinkFails_ShouldSayWhy', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['slide_unknown'] });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await part(page, IDS.sectionUse).click();

  await part(page, IDS.sectionChoice).first().click();

  await expect(part(page, IDS.sectionError)).toHaveText('That slide is no longer in the deck.');
  await expect(part(page, IDS.sectionRow)).toHaveCount(0);
});

test('Keys_InTheSection_ShouldLeaveTheSlideAndEscShouldCloseOnlyTheList', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 2);
  const use = part(page, IDS.sectionUse);
  const choice = part(page, IDS.sectionChoice).first();

  for (const target of [part(page, IDS.sectionOpen), part(page, IDS.sectionAdd), use]) {
    await target.focus();
    await page.keyboard.press('ArrowRight');
    await expect(target).toBeFocused();
    await expect(title(page)).toContainText('Slide 2');
    await page.keyboard.press('ArrowLeft');
    await expect(title(page)).toContainText('Slide 2');
  }
  await use.click();
  await expect(choice).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toContainText('Slide 2');
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toContainText('Slide 2');

  await page.keyboard.press('Escape');

  await expect(part(page, IDS.sectionChoice)).toHaveCount(0);
  await expect(use).toBeFocused();
  // Long enough for a slide window that also took the Esc to have gone.
  await settle(page);
  await expect(title(page)).toContainText('Slide 2');
  // With the list closed, Esc is the slide window's.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('slide-dialog')).toHaveCount(0);
});

test('AddSeveralFiles_ShouldLinkEachToThisSlide', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);

  await choose(page, 'one.pdf', 'two.pdf', 'three.pdf');

  await expect(part(page, IDS.sectionOpen)).toHaveText(['one.pdf', 'two.pdf', 'three.pdf']);
  for (const name of ['one.pdf', 'two.pdf', 'three.pdf'])
    expect(slidesOf(scene, name)).toEqual([1]);
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
]) {
  test(`UseOneFromThisDeck_At${viewport.width}_ShouldNotMakeTheSlideWindowScroll`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(viewport);
    const scene = await stubDeckFilesPage(page);
    await mount(<DeckFilesHarness holdAt={62} />, scene.route);
    await openSlide(page, 1);
    await choose(page, 'one.pdf', 'two.pdf', 'three.pdf', 'four.pdf');
    await expect(part(page, IDS.upload)).toHaveCount(4);
    await part(page, IDS.sectionUse).click();
    await expect(part(page, IDS.sectionChoice)).toHaveCount(6);

    const spare = (testId: string) =>
      page.getByTestId(testId).evaluate((el) => el.scrollHeight - el.clientHeight);
    // The details hold more than they show, so what escapes them would show in the dialog.
    expect(await spare('slide-dialog-details')).toBeGreaterThan(0);
    expect(await spare('slide-dialog')).toBe(0);
  });
}

test('Keys_AfterAPressOnTheSectionsText_ShouldStayInTheSection', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 2);
  const heading = section(page).getByRole('heading', { name: 'Files for this slide' });

  await heading.click();
  await expect(section(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await settle(page);
  await expect(title(page)).toContainText('Slide 2');
  // No ring around the whole section, which a key press would bring out.
  await expect(section(page)).toHaveCSS('outline-style', 'none');

  await part(page, IDS.sectionUse).click();
  await heading.click();
  await page.keyboard.press('Escape');

  await expect(part(page, IDS.sectionChoice)).toHaveCount(0);
  await expect(part(page, IDS.sectionUse)).toBeFocused();
  await settle(page);
  await expect(title(page)).toContainText('Slide 2');
});

test('UseOneFromThisDeck_WhenTheFocusedFileIsRemoved_ShouldDropItAndMoveTheFocus', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openSlide(page, 1);
  await part(page, IDS.sectionUse).click();
  await expect(part(page, IDS.sectionChoice).first()).toBeFocused();

  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files/df_Sample1`, { method: 'DELETE' }),
    scene.deckId,
  );
  pushed(scene);

  await expect(part(page, IDS.sectionChoice)).toHaveCount(5);
  await expect(part(page, IDS.sectionUse)).toBeFocused();
});

test('Dismiss_PressedThreeTimesInOnePlace_ShouldClearThreeRefusals', async ({ mount, page }) => {
  // Tall enough that the details don't scroll: the next row moves up under the pointer.
  await page.setViewportSize({ width: 1280, height: 1400 });
  const scene = await stubDeckFilesPage(page, {
    answers: ['file_too_large', 'file_too_large', 'file_too_large'],
  });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await choose(page, 'one.pdf', 'two.pdf', 'three.pdf');
  await expect(part(page, IDS.uploadDismiss)).toHaveCount(3);

  await part(page, IDS.uploadDismiss).first().click({ clickCount: 3 });

  await expect(part(page, IDS.upload)).toHaveCount(0);
});

test('Upload_ForOneSlide_ShouldShowOnlyThereWhileTheWindowMoves', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page);
  await expect(part(page, IDS.uploadProgress)).toHaveText('Uploading, 62% of 6 B');
  await expect(part(page, IDS.sectionEmpty)).toHaveCount(0);

  await page.getByTestId('slide-dialog-next').click();
  await expect(title(page)).toContainText('Slide 2');
  await expect(part(page, IDS.sectionOpen)).toHaveCount(1);
  await expect(part(page, IDS.upload)).toHaveCount(0);

  await page.getByTestId('slide-dialog-previous').click();
  await expect(part(page, IDS.upload)).toHaveCount(1);
  await page.getByTestId('slide-dialog-next').click();
  await release(page);

  await expect(page.getByTestId(IDS.button)).toHaveText('Files · 7');
  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST]);
  expect(slidesOf(scene, 'notes.pdf')).toEqual([1]);
});

test('Upload_WhenCancelled_ShouldGoAndGiveAddTheFocus', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page);

  await part(page, IDS.uploadCancel).click();

  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.sectionAdd)).toBeFocused();
  await expect(part(page, IDS.sectionEmpty)).toBeVisible();
});

test('Upload_WithATakenName_ShouldAskAndReplaceThatFileOnThisSlideToo', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await choose(page, SECOND);
  await expect(part(page, IDS.upload)).toContainText('Replace the file?');
  await expect(part(page, IDS.uploadMessage)).toHaveText(
    `This deck already has ${SECOND}. Replacing it keeps its slide and its earlier versions.`,
  );

  await part(page, IDS.uploadReplace).click();

  await expect(part(page, IDS.sectionOpen)).toHaveText([SECOND]);
  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.sectionAdd)).toBeFocused();
  expect(slidesOf(scene, SECOND)).toEqual([1, 3]);
});

test('Upload_WithATakenName_ShouldKeepBothOrBeCancelled', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await choose(page, SECOND);
  await part(page, IDS.uploadCancel).click();
  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.sectionAdd)).toBeFocused();
  expect(scene.api.writes).toHaveLength(0);

  await choose(page, SECOND);
  await part(page, IDS.uploadKeepBoth).click();

  await expect(part(page, IDS.sectionOpen)).toHaveCount(1);
  expect(scene.api.writes).toHaveLength(1);
  expect(slidesOf(scene, SECOND)).toEqual([3]);
});

test('Upload_WhenRefused_ShouldSayWhyUntilDismissed', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['file_too_large'] });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await choose(page);
  await expect(part(page, IDS.uploadMessage)).toHaveText(
    'That file is over 50 MB. Link to it from a slide instead.',
  );

  await part(page, IDS.uploadDismiss).click();

  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.sectionAdd)).toBeFocused();
});

test('Upload_WhenItFinishes_ShouldBeSaidOnceAndOnlyForThisSlide', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page);
  await expect(part(page, IDS.uploadProgress)).toBeVisible();
  await expect(status(page)).toHaveText('');

  await release(page);
  await expect(status(page)).toHaveText('notes.pdf is uploaded.');

  // Not again when the section is drawn anew, here or on another slide.
  await page.getByTestId('slide-dialog-next').click();
  await expect(title(page)).toContainText('Slide 2');
  await expect(status(page)).toHaveText('');
  await page.getByTestId('slide-dialog-previous').click();
  await expect(title(page)).toContainText('Slide 1');
  await expect(status(page)).toHaveText('');

  // Nor one that finishes for another slide.
  await choose(page, 'other.pdf');
  await expect(part(page, IDS.upload)).toHaveCount(1);
  await page.getByTestId('slide-dialog-next').click();
  await expect(title(page)).toContainText('Slide 2');
  await release(page);
  await expect(page.getByTestId(IDS.button)).toHaveText('Files · 8');
  await expect(status(page)).toHaveText('');
});

test('Upload_ThatReplacesAFile_ShouldBeSaidWhenItsVersionIsIn', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await choose(page, SECOND);

  await part(page, IDS.uploadReplace).click();

  await expect(status(page)).toHaveText(`${SECOND} is uploaded.`);
});

test('Upload_ThatReplacesTheSameFileFromTwoSlides_ShouldBeSaidOnlyForItsOwn', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page, SECOND);
  await part(page, IDS.uploadReplace).click();
  await expect(part(page, IDS.uploadProgress)).toContainText('62%');
  await page.getByTestId('slide-dialog-next').click();
  await expect(title(page)).toContainText('Slide 2');
  await choose(page, SECOND);
  await part(page, IDS.uploadReplace).click();
  await expect(part(page, IDS.uploadProgress)).toContainText(' 0%');

  // The first slide's goes in, and this one's starts.
  await release(page);
  await expect(part(page, IDS.uploadProgress)).toContainText('62%');
  await expect(status(page)).toHaveText('');

  await release(page);
  await expect(status(page)).toHaveText(`${SECOND} is uploaded.`);
});

test('Upload_ThatReplacesAFileRenamedMeanwhile_ShouldBeSaidByItsNewName', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await joined(scene);
  await openSlide(page, 3);
  await choose(page, SECOND);
  await part(page, IDS.uploadReplace).click();
  await expect(part(page, IDS.uploadProgress)).toContainText('62%');

  await page.evaluate(
    (deck) =>
      fetch(`/api/decks/${deck}/files/df_Sample2`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'renamed.pdf' }),
      }),
    scene.deckId,
  );
  pushed(scene);
  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST, 'renamed.pdf']);
  await release(page);

  await expect(status(page)).toHaveText('renamed.pdf is uploaded.');
});

test('Upload_WhenItFinishesUnderTheFilesWindow_ShouldNotBeSaidHere', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 3);
  await choose(page);
  await expect(part(page, IDS.upload)).toHaveCount(1);
  await part(page, IDS.sectionOpen).first().click();
  await expect(page.getByTestId(IDS.detail)).toBeVisible();

  await release(page);
  await expect(page.getByTestId(IDS.button)).toHaveText('Files · 7');
  await expect(page.getByTestId(IDS.upload)).toHaveCount(0);
  // The Files window says it while it is open over this one.
  await expect(status(page)).toHaveText('');
  await page.getByTestId(IDS.close).click();

  await expect(part(page, IDS.sectionOpen)).toHaveCount(3);
  await expect(status(page)).toHaveText('');
});

test('DoubleClick_OnAChoice_ShouldLinkOnceAndDoNothingElse', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await part(page, IDS.sectionUse).click();

  await part(page, IDS.sectionChoice).first().dblclick();

  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST]);
  await settle(page);
  expect(scene.api.writes).toHaveLength(1);
  await expect(part(page, IDS.sectionChoice)).toHaveCount(0);
  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
});

test('DoubleClick_OnCancel_ShouldNotCancelTheUploadThatTakesItsPlace', async ({ mount, page }) => {
  // Tall enough that the details don't scroll: the next row moves up under the pointer.
  await page.setViewportSize({ width: 1280, height: 1400 });
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page, 'one.pdf');
  await choose(page, 'two.pdf');
  await expect(part(page, IDS.upload)).toHaveCount(2);

  await part(page, IDS.uploadCancel).first().dblclick();

  await expect(part(page, IDS.upload)).toHaveCount(1);
  await settle(page);
  await expect(part(page, IDS.uploadName)).toHaveText('two.pdf');
});

test('Upload_WhenTheNameIsTakenMeanwhile_ShouldKeepTheFocusOnCancel', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 1);
  await choose(page);
  await part(page, IDS.uploadCancel).focus();

  // Another person's file takes the name while it is on its way.
  await page.evaluate(async (deck) => {
    await fetch(`/api/decks/${deck}/files?name=notes.pdf`, { method: 'POST', body: 'theirs' });
  }, scene.deckId);
  await release(page);

  await expect(part(page, IDS.uploadReplace)).toBeVisible();
  await expect(part(page, IDS.uploadCancel)).toBeFocused();
});

test('SlideFiles_With20Files_ShouldTurnAddOffAndStillUseOne', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);

  await expect(part(page, IDS.sectionAdd)).toBeDisabled();
  await expect(part(page, IDS.sectionFull)).toHaveText(
    'This deck has 20 files, which is the most it can hold. Remove one first.',
  );
  await part(page, IDS.sectionUse).click();
  await part(page, IDS.sectionChoice).first().click();
  await expect(part(page, IDS.sectionOpen)).toHaveText([FIRST]);
});

test('SlideFiles_WhenAnotherPersonRemovesAFocusedFile_ShouldDropItsRowAndMoveTheFocus', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openSlide(page, 3);
  await part(page, IDS.sectionOpen).first().focus();

  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files/df_Sample1`, { method: 'DELETE' }),
    scene.deckId,
  );
  pushed(scene);

  await expect(part(page, IDS.sectionOpen)).toHaveText([SECOND]);
  await expect(part(page, IDS.sectionAdd)).toBeFocused();
});

test('SlideFiles_OnASmallPhoneWithLongNames_ShouldFitAndBeBigEnoughToTouch', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const scene = await stubDeckFilesPage(page);
  scene.others.push({
    ...sampleDeckFiles(1)[0],
    id: 'df_Long',
    name: `${'n'.repeat(116)}.pdf`,
    slides: [{ id: deckPage.slides[0].id, number: 1 }],
  });
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 1);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await part(page, IDS.sectionUse).click();
  await expect(part(page, IDS.sectionChoice)).toHaveCount(6);

  await expectNoSidewaysScroll(page);
  const sideways = await section(page).evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sideways).toBeLessThanOrEqual(0);
});

test.describe('on a touch screen', () => {
  test.use(SMALL_PHONE);

  test('SlideFiles_ShouldBeBigEnoughToTouch', async ({ mount, page }) => {
    const scene = await stubDeckFilesPage(page);
    await mount(<DeckFilesHarness />, scene.route);
    await openSlide(page, 3);
    await part(page, IDS.sectionUse).tap();

    for (const target of [
      part(page, IDS.sectionRow).first(),
      part(page, IDS.sectionAdd),
      part(page, IDS.sectionUse),
      part(page, IDS.sectionChoice).first(),
    ])
      await expectTouchSize(target);
  });
});

test('screenshot: slide window files', async ({ mount, page }) => {
  // Tall enough that the slide window's details show the whole section.
  await page.setViewportSize({ width: 1280, height: 1400 });
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openSlide(page, 3);
  await choose(page);
  await expect(part(page, IDS.uploadProgress)).toContainText('62%');
  await page.evaluate(() => document.fonts.ready);

  await expect(section(page)).toHaveScreenshot('slide-files.png');
});
