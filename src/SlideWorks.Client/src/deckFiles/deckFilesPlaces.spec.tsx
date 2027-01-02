import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DeckFilesHarness } from '../test-support/DeckFilesHarness';
import { deckPage } from '../test-support/fixtures/screens';
import { settle } from '../test-support/gate';
import { expectNoSidewaysScroll } from '../test-support/phone';
import { sampleDeckFiles, stubDeckFilesPage } from '../test-support/stubDeckFilesPage';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';

const file = (name: string) => ({
  name,
  mimeType: 'application/pdf',
  buffer: Buffer.from('sample'),
});

const choose = (page: Page, ...names: string[]) =>
  page.getByTestId(IDS.input).setInputFiles(names.map(file));

// The deck is joined and read again for the join: only now does a pushed event arrive, and alone bring a read.
const joined = (reads: () => number) => expect.poll(reads).toBe(2);

const button = (page: Page) => page.getByTestId(IDS.button);
const release = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('harness:release')));

test('FilesButton_WithFiles_ShouldShowTheCountAndMarkTheirSlides', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);

  await expect(button(page)).toHaveText('Files · 6');
  await expect(page.getByTestId(IDS.paperclip)).toHaveCount(2);
  const second = page.locator('[data-testid="deck-thumb"][data-slide="2"]');
  await expect(second.getByRole('img', { name: '1 file' })).toBeVisible();
  const third = page.locator('[data-testid="deck-thumb"][data-slide="3"]');
  await expect(third.getByRole('img', { name: '2 files' })).toBeVisible();
  // Not a button: a click on it opens the slide.
  await third.getByRole('img', { name: '2 files' }).click();
  await expect(page.getByTestId('slide-dialog-title')).toContainText('Slide 3');
});

test('FilesButton_WithNoFiles_ShouldSayFiles', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 0 });
  await mount(<DeckFilesHarness />, scene.route);

  await expect(button(page)).toHaveText('Files');
  await expect(page.getByTestId(IDS.paperclip)).toHaveCount(0);
});

test('DeckPage_ForAReader_ShouldShowNothingOfTheFiles', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, {
    view: { canEdit: false, isOwner: false, access: 'read' },
  });
  const answered = page.waitForResponse((r) => r.url().endsWith(`/api/decks/${scene.deckId}`));
  await mount(<DeckFilesHarness />, scene.route);

  // The view it drew from held files, some on slides.
  const view = (await (await answered).json()) as { files: { items: { slides: unknown[] }[] } };
  expect(view.files.items.filter((item) => item.slides.length > 0)).toHaveLength(2);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect(button(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.paperclip)).toHaveCount(0);
  // A slide with two files, opened.
  await page.locator('[data-testid="deck-thumb"][data-slide="3"]').click();
  await expect(page.getByTestId('selected-notes')).toBeVisible();
  await expect(page.getByTestId(IDS.section)).toHaveCount(0);
});

test('FilesWindow_ShouldTrapTabCloseOnEscAndGiveFocusBack', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);

  await button(page).click();
  const dialog = page.getByRole('dialog', { name: 'Files' });
  await expect(page.getByTestId(IDS.title)).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId(IDS.title)).toBeFocused();
  // Round the window twice over: focus never leaves it.
  const stops = await dialog.locator('button, input').count();
  expect(stops).toBeGreaterThan(6);
  for (let i = 0; i < stops * 2; i += 1) {
    await page.keyboard.press('Tab');
    await expect(dialog.locator(':focus')).toHaveCount(1);
  }

  await page.keyboard.press('Escape');

  await expect(dialog).toHaveCount(0);
  await expect(button(page)).toBeFocused();
});

test('FilesWindow_ShouldShowOneFileAndGoBack', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await button(page).click();

  await page.getByTestId(IDS.rowOpen).first().click();

  await expect(page.getByTestId(IDS.detail).getByTestId(IDS.name)).toHaveText(
    'exercise-4-business-model.pdf',
  );
  await expect(page.getByTestId(IDS.title)).toBeFocused();
  await page.getByTestId(IDS.back).click();
  await expect(page.getByTestId(IDS.list)).toBeVisible();
  await expect(page.getByTestId(IDS.title)).toBeFocused();
});

test('FilesWindow_WhenAnotherPersonRemovesTheOpenFile_ShouldGoToTheListAndSayWhy', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene.reads);
  await button(page).click();
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(page.getByTestId(IDS.name)).toBeVisible();

  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files/df_Sample1`, { method: 'DELETE' }),
    scene.deckId,
  );
  scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });

  await expect(page.getByTestId(IDS.notice)).toHaveText('That file is no longer in this deck.');
  await expect(page.getByTestId(IDS.row)).toHaveCount(5);
});

test('Upload_WhenTheWindowCloses_ShouldGoOnAndShowAgain', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await button(page).click();
  await choose(page, 'notes.pdf');
  await expect(page.getByTestId(IDS.uploadProgress)).toHaveText('Uploading, 62% of 6 B');

  await page.getByTestId(IDS.close).click();
  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  await button(page).click();

  await expect(page.getByTestId(IDS.upload)).toContainText('notes.pdf');
  await release(page);
  await expect(page.getByTestId(IDS.upload)).toHaveCount(0);
  await expect(button(page)).toHaveText('Files · 7');
});

test('Upload_WhenAPageReadBeganBeforeItFinished_ShouldKeepTheNewFile', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await button(page).click();
  await choose(page, 'notes.pdf');
  await expect(page.getByTestId(IDS.upload)).toHaveCount(1);
  await joined(scene.reads);
  const before = scene.reads();
  const answer = scene.holdNextRead();
  scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });
  await expect.poll(scene.reads).toBe(before + 1);

  await release(page);
  await expect(button(page)).toHaveText('Files · 7');
  await expect.poll(scene.reads).toBe(before + 2);
  const old = page.waitForResponse((r) => r.url().endsWith(`/api/decks/${scene.deckId}`));
  answer();
  await (await old).finished();

  await expect(button(page)).toHaveText('Files · 7');
});

test('FilesChanged_ShouldBringInAnotherPersonsFile', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await expect(button(page)).toHaveText('Files · 6');
  await joined(scene.reads);

  scene.others.push({ ...sampleDeckFiles(1)[0], id: 'df_Theirs', name: 'theirs.pdf' });
  scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });

  await expect(button(page)).toHaveText('Files · 7');
});

test('LeaveGuard_WhileAFileUploads_ShouldAskForAnotherPageAndNotForASlide', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={10} />, scene.route);
  await button(page).click();
  await choose(page, 'notes.pdf');
  await expect(page.getByTestId(IDS.upload)).toHaveCount(1);
  await page.getByTestId(IDS.close).click();

  await page.getByTestId('deck-thumb-select').first().click();
  await expect(page.getByTestId('slide-dialog-title')).toContainText('Slide 1');
  await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
  await page.getByTestId('slide-dialog-close').click();
  await expect(page.getByTestId('slide-dialog')).toHaveCount(0);

  await page.getByRole('link', { name: 'All decks' }).click();

  const dialog = page.getByRole('dialog', { name: 'Stop the upload?' });
  await expect(dialog).toBeVisible();
  await page.getByTestId('leave-stay').click();
  await expect(page.getByTestId('deck-title')).toBeVisible();
  await page.getByRole('link', { name: 'All decks' }).click();
  await page.getByTestId('leave-go').click();
  await expect(page.getByText('Decks list')).toBeVisible();
});

// The question is open over an upload that is still going.
async function askToStop(page: Page, mount: () => Promise<unknown>) {
  await mount();
  await button(page).click();
  await choose(page, 'notes.pdf');
  await page.getByTestId(IDS.close).click();
  await page.getByRole('link', { name: 'All decks' }).click();
  await expect(page.getByTestId('leave-dialog')).toBeVisible();
}

test('LeaveGuard_WhenTheUploadIsRefusedWhileItAsks_ShouldStayToShowIt', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['file_too_large'] });
  await askToStop(page, () => mount(<DeckFilesHarness holdAt={10} />, scene.route));

  await release(page);

  await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
  // Long enough for a page that left to have gone.
  await settle(page);
  await expect(page.getByTestId('deck-title')).toBeVisible();
  await button(page).click();
  await expect(page.getByTestId(IDS.uploadMessage)).toHaveText(
    'That file is over 50 MB. Link to it from a slide instead.',
  );
  // With nothing left to lose, the next try leaves.
  await page.getByTestId(IDS.close).click();
  await page.getByRole('link', { name: 'All decks' }).click();
  await expect(page.getByText('Decks list')).toBeVisible();
});

test('LeaveGuard_WhenTheUploadFinishesWhileItAsks_ShouldLeave', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await askToStop(page, () => mount(<DeckFilesHarness holdAt={10} />, scene.route));

  await release(page);

  await expect(page.getByText('Decks list')).toBeVisible();
});

const openSlide = async (page: Page, number: number) => {
  await page.locator(`[data-testid="deck-thumb"][data-slide="${number}"]`).click();
  await expect(page.getByTestId('slide-dialog-title')).toContainText(`Slide ${number}`);
};
const slideTitle = (page: Page) => page.getByTestId('slide-dialog-title');
const section = (page: Page) => page.getByTestId(IDS.section);

for (const canComment of [true, false]) {
  test(`SlideFiles_WhenCanCommentIs${canComment}_ShouldSitUnderTheNotes`, async ({
    mount,
    page,
  }) => {
    const scene = await stubDeckFilesPage(page, { view: { canComment } });
    await mount(<DeckFilesHarness />, scene.route);
    await openSlide(page, 3);

    await expect(page.getByTestId('slide-details-tab-feedback')).toHaveCount(canComment ? 1 : 0);
    await expect(section(page)).toHaveCount(1);
    await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveCount(2);
    const notes = (await page.getByTestId('selected-notes').boundingBox())!;
    expect((await section(page).boundingBox())!.y).toBeGreaterThan(notes.y + notes.height);
  });
}

test('SlideFiles_OnTheFeedbackTab_ShouldNotShow', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);
  await expect(section(page)).toHaveCount(1);

  await page.getByTestId('slide-details-tab-feedback').click();

  await expect(section(page)).toHaveCount(0);
});

test('ArrowKeys_InTheSlideSectionAndOnTheTabs_ShouldLeaveTheSlide', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 2);

  // One press at a time: a turn and back would end on the same slide.
  await section(page).getByTestId(IDS.sectionOpen).focus();
  await page.keyboard.press('ArrowRight');
  await expect(section(page).getByTestId(IDS.sectionOpen)).toBeFocused();
  await expect(slideTitle(page)).toContainText('Slide 2');
  await page.keyboard.press('ArrowLeft');
  await expect(slideTitle(page)).toContainText('Slide 2');

  await page.getByTestId('slide-details-tab-notes').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('slide-details-tab-feedback')).toBeFocused();
  await expect(slideTitle(page)).toContainText('Slide 2');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('slide-details-tab-notes')).toBeFocused();
  await expect(slideTitle(page)).toContainText('Slide 2');

  // The arrows still turn the slide from elsewhere.
  await page.getByTestId('slide-dialog-title').focus();
  await page.keyboard.press('ArrowRight');
  await expect(slideTitle(page)).toContainText('Slide 3');
});

test('FilesWindow_OverTheSlideWindow_ShouldCloseAloneOnEsc', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);
  const opener = section(page).getByTestId(IDS.sectionOpen).first();

  await opener.click();
  await expect(page.getByTestId(IDS.detail).getByTestId(IDS.name)).toHaveText(
    'exercise-4-business-model.pdf',
  );
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');

  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  await expect(opener).toBeFocused();
  // Long enough for a slide window that also took the Esc to have gone.
  await settle(page);
  await expect(slideTitle(page)).toContainText('Slide 3');
  // The next Esc is the slide window's.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('slide-dialog')).toHaveCount(0);
});

// Another person removes the file: its window, opened from somewhere that goes with it, returns to the list.
const removeElsewhere = async (
  page: Page,
  scene: Awaited<ReturnType<typeof stubDeckFilesPage>>,
) => {
  await page.evaluate(
    (deck) => fetch(`/api/decks/${deck}/files/df_Sample1`, { method: 'DELETE' }),
    scene.deckId,
  );
  scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });
  await expect(page.getByTestId(IDS.notice)).toBeVisible();
};

test('FilesWindow_WhenItsOpenerInTheSlideWindowHasGone_ShouldFocusTheSlideTitle', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene.reads);
  await openSlide(page, 3);
  await section(page).getByTestId(IDS.sectionOpen).first().click();
  await expect(page.getByTestId(IDS.name)).toBeVisible();
  await removeElsewhere(page, scene);
  await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveCount(1);

  await page.keyboard.press('Escape');

  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  await expect(slideTitle(page)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(slideTitle(page)).toContainText('Slide 2');
});

test('FilesWindow_WhenTheSlideWindowItOpenedFromHasGone_ShouldFocusTheHeaderButton', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openSlide(page, 3);
  await section(page).getByTestId(IDS.sectionOpen).first().click();
  await expect(page.getByTestId(IDS.name)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('harness:back')));
  await expect(page.getByTestId('slide-dialog')).toHaveCount(0);

  await page.getByTestId(IDS.close).click();

  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  await expect(button(page)).toBeFocused();
});

test('SlideWindow_WhenItsSlideIsDeleted_ShouldShowTheFilesOfTheSlideNowShown', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene.reads);
  await openSlide(page, 3);
  await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveCount(2);

  await page.route(`**/api/decks/${scene.deckId}`, (route) =>
    route.fulfill({
      json: {
        ...deckPage,
        slides: deckPage.slides.slice(0, 2),
        files: { ...scene.api.view(), items: sampleDeckFiles(1) },
      },
    }),
  );
  scene.hub.push({ type: 'deckChanged', deckId: scene.deckId });

  await expect(slideTitle(page)).toContainText('Slide 2 of 2');
  await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveText([
    'exercise-4-business-model.pdf',
  ]);
});

test('SlideWindow_WhenAnotherSlideTakesItsNumber_ShouldStartItsFilesAfresh', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene.reads);
  await openSlide(page, 2);
  await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveCount(1);
  // What the section holds of its own goes with its element.
  await section(page).evaluate((element) => element.setAttribute('data-first', 'true'));
  await expect(section(page)).toHaveAttribute('data-first', 'true');

  const [, second, third] = deckPage.slides;
  await page.route(`**/api/decks/${scene.deckId}`, (route) =>
    route.fulfill({
      json: {
        ...deckPage,
        slides: [
          { ...second, number: 1 },
          { ...third, number: 2 },
        ],
        files: {
          ...scene.api.view(),
          items: sampleDeckFiles(2).map((item) => ({
            ...item,
            slides: [{ id: third.id, number: 2 }],
          })),
        },
      },
    }),
  );
  scene.hub.push({ type: 'deckChanged', deckId: scene.deckId });

  await expect(section(page).getByTestId(IDS.sectionOpen)).toHaveCount(2);
  await expect(slideTitle(page)).toContainText('Slide 2 of 2');
  await expect(section(page)).not.toHaveAttribute('data-first');
});

test('Thumbnail_WithLargeTextOnAPhone_ShouldKeepTheFeedbackBadgeOffThePaperclip', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const scene = await stubDeckFilesPage(page);
  const third = deckPage.slides[2];
  scene.others.push(
    ...sampleDeckFiles(20)
      .slice(6)
      .concat(sampleDeckFiles(20).slice(2, 6))
      .map((item, i) => ({ ...item, id: `df_More${i}`, slides: [{ id: third.id, number: 3 }] })),
  );
  await page.route(`**/api/decks/${scene.deckId}/feedback`, (route) =>
    route.fulfill({
      json: {
        slides: [{ slide: 3, threads: Array.from({ length: 12 }, () => ({ resolved: false })) }],
      },
    }),
  );
  await mount(<DeckFilesHarness />, scene.route);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });

  const thumb = page.locator('[data-testid="deck-thumb"][data-slide="3"]');
  const clip = thumb.getByTestId(IDS.paperclip);
  const badge = thumb.getByTestId('feedback-count-badge');
  await expect(clip).toHaveText('20');
  await expect(badge).toHaveText('12');
  const a = (await clip.boundingBox())!;
  const b = (await badge.boundingBox())!;
  const apart =
    a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  expect(apart, JSON.stringify({ clip: a, badge: b })).toBe(true);
  // The badge keeps its corner and the paperclip stays left.
  expect(a.x).toBeLessThan(b.x);
  expect(a.y).toBeLessThan(b.y);
  // And both whole: the picture clips what sticks out of it.
  const frame = (await thumb.getByTestId('deck-thumb-select').boundingBox())!;
  for (const box of [a, b]) {
    const where = JSON.stringify({ frame, box });
    expect(box.y, where).toBeGreaterThanOrEqual(frame.y);
    expect(box.x, where).toBeGreaterThanOrEqual(frame.x);
    expect(box.x + box.width, where).toBeLessThanOrEqual(frame.x + frame.width);
    expect(box.y + box.height, where).toBeLessThanOrEqual(frame.y + frame.height);
  }
});

for (const width of [320, 360, 768]) {
  test(`DeckHeader_At${width}_ShouldKeepFilesInItsPlace`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 800 });
    const scene = await stubDeckFilesPage(page, { files: 20 });
    await mount(<DeckFilesHarness />, scene.route);
    await expect(button(page)).toHaveText('Files · 20');

    const order = await button(page)
      .locator('..')
      .locator('button, a[data-testid="deck-present"]')
      .evaluateAll((all) => all.map((element) => element.getAttribute('data-testid')));
    const at = (id: string) => order.indexOf(id);
    // Stacked under 640 px: Present, Files, Share, the talk length, Delete.
    const expected =
      width < 640
        ? ['deck-present', IDS.button, 'deck-share', 'talk-length', 'deck-delete']
        : [IDS.button, 'deck-share', 'deck-delete', 'talk-length', 'deck-present'];
    expect(expected.map(at)).not.toContain(-1);
    expect([...expected].sort((a, b) => at(a) - at(b))).toEqual(expected);
    await expectNoSidewaysScroll(page);
  });
}

test('Thumbnail_WithRoomForBoth_ShouldPutThePaperclipLeftOfTheFeedbackBadge', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await page.route(`**/api/decks/${scene.deckId}/feedback`, (route) =>
    route.fulfill({ json: { slides: [{ slide: 3, threads: [{ resolved: false }] }] } }),
  );
  await mount(<DeckFilesHarness />, scene.route);

  const thumb = page.locator('[data-testid="deck-thumb"][data-slide="3"]');
  await expect(thumb.getByTestId('feedback-count-badge')).toHaveText('1');
  const frame = (await thumb.getByTestId('deck-thumb-select').boundingBox())!;
  const clip = (await thumb.getByTestId(IDS.paperclip).boundingBox())!;
  const badge = (await thumb.getByTestId('feedback-count-badge').boundingBox())!;
  expect(clip.y).toBeCloseTo(badge.y, 0);
  expect(clip.x - frame.x).toBeLessThan(8);
  expect(frame.x + frame.width - (badge.x + badge.width)).toBeLessThan(8);
});

test('screenshot: deck page with files', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await expect(page.getByTestId(IDS.paperclip)).toHaveCount(2);
  await expect(page.locator('[data-testid="deck-thumbs"]')).toHaveAttribute(
    'data-checks-measured',
    'true',
  );
  await expect(page).toHaveScreenshot('deck-page-files.png');
});
