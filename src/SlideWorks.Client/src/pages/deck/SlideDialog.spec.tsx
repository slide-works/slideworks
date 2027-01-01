import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPageSlide, DeckPageView, LooksView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import type { QaControlView, QaSettings } from '../../qa/types';
import { QA_SETTINGS_CARD_TEST_IDS as QA } from '../../qa/testIds';
import { DeckPageChecksHarness } from '../../test-support/DeckPageChecksHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import { longerDeckPage } from '../../test-support/fixtures/longerDecks';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { HistoryButtons } from '../../test-support/HistoryButtons';
import { LocationProbe } from '../../test-support/LocationProbe';
import { feedbackStates } from '../../test-support/feedbackStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { SLIDE_DIALOG_TEST_IDS as IDS } from './testIds';

const deckPath = `/api/decks/${deckPage.id}`;
const pagePath = `/decks/${deckPage.id}`;
const at = (hash = '') => ({ hooksConfig: { route: `${pagePath}${hash}` } });
const looks: LooksView = {
  templates: TEMPLATES.map(looksTemplateOf),
  palettes: PALETTES.map(looksPaletteOf),
};

test.beforeEach(async ({ page }) => {
  await page.route('**/api/looks', (r) => r.fulfill({ json: looks }));
  await page.route(`**${deckPage.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  // SW-2086: every test opens a slide dialog, which now mounts AuthorFeedbackPanel (useFeedback). Most tests have
  // nothing to say about feedback, so this answers it with none; a test that cares overrides this route itself.
  await page.route(`**${deckPath}/feedback`, (r) => r.fulfill({ json: { slides: [] } }));
});

async function stubs(page: Page, view: DeckPageView = deckPage, control?: QaControlView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const qa = await stubQaControlApi(page, view.id, {
    control: control ?? qaControlView('live'),
  });
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: view } });
  return { hub, qa };
}

const app = (
  <LocationProbe>
    <AppRoutes />
    <HistoryButtons />
  </LocationProbe>
);

const thumb = (page: Page, number: number) => page.getByTestId('deck-thumb-select').nth(number - 1);
const title = (page: Page) => page.getByTestId(IDS.title);
const dialog = (page: Page) => page.getByTestId(IDS.dialog);
const location = (page: Page) => page.getByTestId('location');
// The history buttons sit behind the modal dialog, so they are clicked without the pointer.
const back = (page: Page) => page.getByTestId('history-back').dispatchEvent('click');
const forward = (page: Page) => page.getByTestId('history-forward').dispatchEvent('click');

test('SlideDialog_WhenAThumbnailIsClicked_ShouldOpenItsSlideLargeAndFocusTheHeading', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at());
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect(dialog(page)).toHaveCount(0);

  await thumb(page, 2).click();

  await expect(title(page)).toHaveText('Slide 2 of 3');
  await expect(title(page)).toBeFocused();
  await expect(dialog(page).getByTestId('slide-2')).toHaveCount(1);
  await expect(location(page)).toHaveText(`${pagePath}#2`);
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Slide 2 of 3');
});

test('SlideDialog_WhenEnterIsPressedOnAThumbnail_ShouldOpenIt', async ({ mount, page }) => {
  await stubs(page);
  await mount(app, at());

  await thumb(page, 3).press('Enter');

  await expect(title(page)).toHaveText('Slide 3 of 3');
  await expect(title(page)).toBeFocused();
});

test('SlideDialog_WhenTheAddressNamesASlide_ShouldOpenIt', async ({ mount, page }) => {
  await stubs(page);
  await mount(app, at('#2'));

  await expect(title(page)).toHaveText('Slide 2 of 3');
});

test('SlideDialog_WhenTheAddressNamesASlideTheDeckLacks_ShouldShowTheGrid', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at('#99'));

  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await expect(page.getByTestId('deck-thumbs')).toHaveAttribute('data-checks-measured', 'true');
  await expect(dialog(page)).toHaveCount(0);
  await expect(location(page)).toHaveText(`${pagePath}#99`);
});

test('SlideDialog_WhenSteppedThenBack_ShouldHaveReplacedTheAddressAndClose', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at());
  await thumb(page, 1).click();

  await page.getByTestId(IDS.next).click();
  await expect(location(page)).toHaveText(`${pagePath}#2`);
  await page.getByTestId(IDS.next).click();
  await expect(location(page)).toHaveText(`${pagePath}#3`);
  await expect(page.getByTestId(IDS.next)).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId(IDS.previous).click();
  await expect(title(page)).toHaveText('Slide 2 of 3');

  // One entry was pushed: one Back leaves the dialog.
  await back(page);
  await expect(dialog(page)).toHaveCount(0);
  await expect(location(page)).toHaveText(pagePath);
});

test('SlideDialog_WhenClosed_ShouldGoBackOverItsEntryAndFocusTheShownSlidesThumbnail', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at());
  await thumb(page, 1).click();
  await page.getByTestId(IDS.next).click();

  await page.getByTestId(IDS.close).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(location(page)).toHaveText(pagePath);
  await expect(thumb(page, 2)).toBeFocused();
  await expect(thumb(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await forward(page);
  await expect(title(page)).toHaveText('Slide 2 of 3');
});

test('SlideDialog_WhenClosedAfterOpeningFromTheAddress_ShouldDropTheNumber', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at('#2'));

  await page.getByTestId(IDS.close).click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(location(page)).toHaveText(pagePath);
  await expect(thumb(page, 2)).toBeFocused();
});

test('SlideDialog_WhenTheShownSlideIsOutOfView_ShouldScrollItsThumbnailInOnClose', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 300 });
  await stubs(page, longerDeckPage);
  await mount(app, at());
  await thumb(page, 1).click();
  for (let step = 0; step < 3; step++) await page.getByTestId(IDS.next).click();
  await expect(title(page)).toHaveText('Slide 4 of 4');

  await page.keyboard.press('Escape');

  await expect(thumb(page, 4)).toBeFocused();
  await expect(thumb(page, 4)).toBeInViewport();
});

test('SlideDialog_WhenEscIsPressedWithTheMenuOpen_ShouldCloseTheMenuFirst', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at('#2'));
  await page.getByTestId(IDS.presentMenu).click();
  await expect(page.getByTestId(IDS.presentHere)).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId(IDS.presentHere)).toHaveCount(0);
  await expect(page.getByTestId(IDS.presentMenu)).toBeFocused();
  await expect(dialog(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('SlideDialog_WhenClickedOutside_ShouldCloseAnOpenMenuFirstThenTheDialog', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at('#2'));
  await page.getByTestId(IDS.presentMenu).click();

  await page.mouse.click(5, 5);
  await expect(page.getByTestId(IDS.presentHere)).toHaveCount(0);
  await expect(dialog(page)).toBeVisible();

  // Inside the dialog, on nothing: it stays.
  await title(page).click();
  await expect(dialog(page)).toBeVisible();

  await page.mouse.click(5, 5);
  await expect(dialog(page)).toHaveCount(0);
});

test('SlideDialog_WhenArrowKeysArePressed_ShouldStepExceptInAFieldOrTheMenu', async ({
  mount,
  page,
}) => {
  await stubs(page);
  await mount(app, at('#2'));
  await expect(title(page)).toBeFocused();

  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Slide 3 of 3');
  await page.keyboard.press('ArrowRight');
  await expect(title(page)).toHaveText('Slide 3 of 3');
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('Slide 2 of 3');

  await page.getByTestId(QA.slideReactions).focus();
  await page.keyboard.press('ArrowRight');
  await page.getByTestId(IDS.presentMenu).click();
  await page.keyboard.press('ArrowLeft');
  await expect(title(page)).toHaveText('Slide 2 of 3');
});

test('SlideDialog_WhenArrowsArePressedQuickly_ShouldMoveOneSlideForEachAndStopAtTheEnds', async ({
  mount,
  page,
}) => {
  await stubs(page, longerDeckPage);
  await mount(app, at('#1'));
  await expect(title(page)).toBeFocused();
  // All in one turn of the page, so no slide is drawn between two presses.
  const press = (key: string, times: number) =>
    title(page).evaluate(
      (heading, [name, count]) => {
        for (let n = 0; n < Number(count); n++)
          heading.dispatchEvent(new KeyboardEvent('keydown', { key: String(name), bubbles: true }));
      },
      [key, times] as const,
    );

  await press('ArrowRight', 3);
  await expect(title(page)).toHaveText('Slide 4 of 4');
  await expect(location(page)).toHaveText(`${pagePath}#4`);

  await press('ArrowLeft', 2);
  await expect(title(page)).toHaveText('Slide 2 of 4');

  await press('ArrowLeft', 3);
  await expect(title(page)).toHaveText('Slide 1 of 4');
  await press('ArrowRight', 1);
  await expect(title(page)).toHaveText('Slide 2 of 4');
});

test('SlideDialog_WhenSwiped_ShouldStep', async ({ mount, page }) => {
  await stubs(page);
  await mount(app, at('#2'));
  const slide = page.getByTestId(IDS.slide);
  const swipe = async (from: number, to: number) => {
    const finger = (clientX: number) => ({ identifier: 0, clientX, clientY: 100 });
    await slide.dispatchEvent('touchstart', {
      touches: [finger(from)],
      changedTouches: [finger(from)],
    });
    await slide.dispatchEvent('touchend', { touches: [], changedTouches: [finger(to)] });
  };

  await swipe(300, 100);
  await expect(title(page)).toHaveText('Slide 3 of 3');
  await swipe(100, 300);
  await expect(title(page)).toHaveText('Slide 2 of 3');
  await swipe(100, 120);
  await expect(title(page)).toHaveText('Slide 2 of 3');
});

test('SlideDialog_WhenTheOpenSlideIsDeletedByAReRead_ShouldShowTheLastSlide', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page);
  let reads = 0;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${deckPath}`, (r) => {
    reads += 1;
    return r.fulfill({ json: reads <= 2 ? longerDeckPage : deckPage });
  });
  await mount(app, at('#4'));
  await expect(title(page)).toHaveText('Slide 4 of 4');
  // One join: the deck page's own. SW-2184's tab bar lazy-mounts AuthorFeedbackPanel only when the Feedback tab is
  // active, so its separate useFeedback subscription does not start until the tab is clicked.
  await expect.poll(() => hub.joined).toEqual([deckPage.id]);
  await expect.poll(() => reads).toBe(2);

  hub.push({ type: 'deckChanged', deckId: deckPage.id });

  await expect(title(page)).toHaveText('Slide 3 of 3');
  await expect(location(page)).toHaveText(`${pagePath}#3`);
});

test('SlideDialog_WhenASlideHasANumberAbove1_ShouldPresentFromIt', async ({ mount, page }) => {
  await stubs(page);
  await mount(app, at('#2'));
  const present = page.getByTestId(IDS.present);
  await expect(present).toHaveText('▶ Present from slide 2');
  await expect(present).toHaveAttribute('href', `${deckPage.playUrl}#2`);
  await page.getByTestId(IDS.presentMenu).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Present from slide 2The player in this tab.',
    'Present from slide 1The player in this tab.',
  ]);
  await expect(page.getByTestId(IDS.presentFirst)).toHaveAttribute('href', deckPage.playUrl);
  await expect(page.getByTestId(IDS.liveHint)).toHaveCount(0);
  // The header's Present is as it was.
  await expect(page.getByTestId('deck-present')).toHaveAttribute('href', deckPage.playUrl);

  await present.click();
  await expect(location(page)).toHaveText(`${deckPage.playUrl}#2`);
});

test('SlideDialog_WhenSlide1IsOpen_ShouldJustSayPresent', async ({ mount, page }) => {
  await stubs(page);
  await mount(app, at('#1'));

  await expect(page.getByTestId(IDS.present)).toHaveText('▶ Present');
  await expect(page.getByTestId(IDS.present)).toHaveAttribute('href', deckPage.playUrl);
  await page.getByTestId(IDS.presentMenu).click();
  await expect(page.getByRole('menuitem')).toHaveCount(1);
});

test('SlideDialog_WhenATalkIsLive_ShouldPresentWithoutANumberAndSayWhy', async ({
  mount,
  page,
}) => {
  await stubs(page, { ...deckPage, join: { ...deckPage.join, live: true } });
  await mount(app, at('#2'));

  await expect(page.getByTestId(IDS.present)).toHaveText('▶ Present');
  await expect(page.getByTestId(IDS.present)).toHaveAttribute('href', deckPage.playUrl);
  await expect(page.getByTestId(IDS.liveHint)).toHaveText(
    '● The talk is live, so Present opens at the slide the room is on.',
  );
});

test('SlideDialog_WhenThePersonCanOnlyView_ShouldShowNotesAndNoSwitches', async ({
  mount,
  page,
}) => {
  const { qa } = await stubs(page, {
    ...deckPage,
    isOwner: false,
    canEdit: false,
    access: 'read',
  });
  await mount(app, at('#1'));

  await expect(page.getByTestId('selected-notes')).toHaveText(deckPage.slides[0].notes!);
  await expect(page.getByTestId(QA.slideQuestions)).toHaveCount(0);
  await expect(page.getByTestId(QA.slideReactions)).toHaveCount(0);
  expect(qa.calls).toEqual([]);
});

test('SlideDialog_WhenOpen_ShouldNotRunAVideo', async ({ mount, page }) => {
  const video = {
    ...deckPage.slides[0],
    layout: 'video',
    slots: { headline: 'A video', url: 'https://youtu.be/dQw4w9WgXcQ', play: 'auto' },
  } as DeckPageSlide;
  await stubs(page, { ...deckPage, slides: [video] });
  await page.route('https://i.ytimg.com/**', (r) => r.abort());
  await mount(app, at('#1'));

  await expect(dialog(page).getByTestId('layout-video')).toBeVisible();
  await expect(page.getByTestId('video-frame')).toHaveCount(0);
});

test('SlideDialog_WhenItSteps_ShouldNotMeasureTheSlidesAgain', async ({ mount, page }) => {
  await stubs(page);
  await mount(<DeckPageChecksHarness measured={[]} />, at());
  const measured = () => page.evaluate(() => window.swMeasureCalls ?? []);
  await expect(page.getByTestId('deck-thumbs')).toHaveAttribute('data-checks-measured', 'true');
  await expect.poll(measured).toEqual([1, 2, 3]);

  await thumb(page, 1).click();
  await page.getByTestId(IDS.next).click();
  await expect(title(page)).toHaveText('Slide 2 of 3');
  await page.getByTestId(IDS.close).click();

  await expect(dialog(page)).toHaveCount(0);
  expect(await measured()).toEqual([1, 2, 3]);
});

test('SlideDialog_WhenTheSlideHasNotesWithMarks_ShouldRenderThemAsInThePresenter', async ({
  mount,
  page,
}) => {
  const slides = deckPage.slides.map((slide) => ({
    ...slide,
    notes: ['**Say:** hello\n- first\n- second', 'a **lone marker', '<b>x</b>'][slide.number - 1],
  })) as DeckPageSlide[];
  await stubs(page, { ...deckPage, slides });
  await mount(app, at('#1'));
  const notes = page.getByTestId('selected-notes');
  await expect(notes.locator('b')).toHaveText(['Say:']);
  await expect(notes.locator('ul > li')).toHaveText(['first', 'second']);

  await page.getByTestId(IDS.next).click();
  await expect(notes).toHaveText('a **lone marker');
  await expect(notes.locator('b')).toHaveCount(0);

  await page.getByTestId(IDS.next).click();
  await expect(notes).toHaveText('<b>x</b>');
  await expect(notes.locator('b')).toHaveCount(0);
});

// The slide's Q&A switches. The live sample: slide 3 has questions off, every other slide both on.

const withSettings = (settings: Partial<QaSettings>): QaControlView => {
  const view = qaControlView('live');
  return { ...view, settings: { ...view.settings, ...settings } };
};

test('SlideDialog_WhenASlideIsOpen_ShouldShowItsSwitchesAndSendJustTheChange', async ({
  mount,
  page,
}) => {
  const { qa } = await stubs(page);
  await mount(app, at('#3'));
  await expect(page.getByTestId(QA.slideQuestions)).toHaveAccessibleName('Slide 3: questions');
  await expect(page.getByTestId(QA.slideQuestions)).not.toBeChecked();
  await expect(page.getByTestId(QA.slideReactions)).toHaveAccessibleName('Slide 3: reactions');
  await expect(page.getByTestId(QA.slideReactions)).toBeChecked();

  // A slide the view doesn't list has both on.
  await page.getByTestId(IDS.previous).click();
  await expect(page.getByTestId(QA.slideQuestions)).toHaveAccessibleName('Slide 2: questions');
  await expect(page.getByTestId(QA.slideQuestions)).toBeChecked();
  await expect(page.getByTestId(QA.slideReactions)).toBeChecked();

  await page.getByTestId(QA.slideReactions).click();
  await expect(page.getByTestId(QA.slideReactions)).not.toBeChecked();
  expect(qa.calls.filter((c) => c.call !== 'read')).toEqual([
    { call: 'slide', slide: 2, body: { reactions: false } },
  ]);
});

test('SlideDialog_WhenTheDeckIsNotLive_ShouldStillChangeTheSwitch', async ({ mount, page }) => {
  const { qa } = await stubs(page, deckPage, qaControlView('notLive'));
  await mount(app, at('#1'));

  await page.getByTestId(QA.slideQuestions).click();

  await expect(page.getByTestId(QA.slideQuestions)).not.toBeChecked();
  expect(qa.calls.filter((c) => c.call !== 'read')).toEqual([
    { call: 'slide', slide: 1, body: { questions: false } },
  ]);
});

test('SlideDialog_WhenTheDeckHasAFeatureOff_ShouldDisableTheSwitchWithItsReason', async ({
  mount,
  page,
}) => {
  await stubs(page, deckPage, withSettings({ questions: 'off', reactions: false }));
  await mount(app, at('#1'));

  for (const [id, reasonId, reason] of [
    [QA.slideQuestions, QA.slideQuestionsReason, 'Questions are off for the deck'],
    [QA.slideReactions, QA.slideReactionsReason, 'Reactions are off for the deck'],
  ]) {
    await expect(page.getByTestId(id)).toBeDisabled();
    await expect(page.getByTestId(reasonId)).toHaveText(reason);
    await expect(page.getByTestId(id)).toHaveAccessibleDescription(reason);
  }
});

test('SlideDialog_WhenQuestionsAreOnlyClosed_ShouldLeaveBothSwitchesEnabled', async ({
  mount,
  page,
}) => {
  await stubs(page, deckPage, withSettings({ questions: 'closed' }));
  await mount(app, at('#1'));

  await expect(page.getByTestId(QA.slideQuestions)).toBeEnabled();
  await expect(page.getByTestId(QA.slideReactions)).toBeEnabled();
  await expect(page.getByTestId(QA.slideQuestionsReason)).toHaveCount(0);
  await expect(page.getByTestId(QA.slideReactionsReason)).toHaveCount(0);
});

test('SlideDialog_WhenASwitchChangeFails_ShouldSayWhyAndPutItBack', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubQaControlApi(page, deckPage.id, {
    control: qaControlView('live'),
    routes: { slide: { status: 500 } },
  });
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(app, at('#1'));

  await page.getByTestId(QA.slideReactions).click();

  await expect(dialog(page).getByRole('alert')).toContainText(
    "Couldn't change this slide's switch.",
  );
  await expect(page.getByTestId(QA.slideReactions)).toBeChecked();
});

for (const [name, width, height] of [
  ['desktop', 1280, 900],
  ['phone', 390, 844],
] as const) {
  test(`screenshot: slide dialog at ${name} width`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    await stubs(page);
    await mount(<AppRoutes />, at('#2'));
    await expect(page.getByTestId(QA.slideReactions)).toBeVisible();
    await expect(page.getByTestId('deck-thumbs')).toHaveAttribute('data-checks-measured', 'true');
    await expect(page).toHaveScreenshot(`slide-dialog-${name}.png`);
  });
}

test('SlideDialog_WhenTheTextIsTwiceAsLargeOnAPhone_ShouldKeepCloseInside', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubs(page);
  await mount(app, at('#3'));
  await page.addStyleTag({ content: 'html { font-size: 200% }' });

  const box = (await page.getByTestId(IDS.close).boundingBox())!;
  const frame = (await dialog(page).boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
});

// The author's feedback where it is read (D1): in the open slide's window, scrolled to under the notes and checks.
for (const [name, width, height] of [
  ['desktop', 1280, 900],
  ['phone', 390, 844],
] as const) {
  test(`screenshot: slide dialog feedback at ${name} width`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height });
    await stubs(page);
    await page.route(`**${deckPath}/feedback`, (r) =>
      r.fulfill({ json: { slides: [{ slide: 2, threads: feedbackStates }] } }),
    );
    await mount(<AppRoutes />, at('#2'));
    await expect(page.getByTestId(QA.slideReactions)).toBeVisible();
    await expect(page.getByTestId('deck-thumbs')).toHaveAttribute('data-checks-measured', 'true');
    await page.getByTestId('slide-details-tab-feedback').click();
    const first = page.getByTestId('feedback-thread-fb-waiting');
    await expect(first).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await first.evaluate((row) => row.scrollIntoView({ block: 'center' }));
    await expect(page).toHaveScreenshot(`slide-dialog-feedback-${name}.png`);
  });
}
