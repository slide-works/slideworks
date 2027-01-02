import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { deckFiles } from '../../test-support/fixtures/screens';
import {
  presentationControl,
  presentationState,
  presenterView,
} from '../../test-support/fixtures/presenting';
import { runningWith } from '../../test-support/fixtures/countdown';
import { foldHalfOpen, unfold } from '../../test-support/halfOpen';
import { FILE_SLIDE, handOutHarness } from '../../test-support/HandOutHarness';
import {
  expectNoSidewaysScroll,
  expectUncovered,
  fontsLoaded,
  PHONE,
} from '../../test-support/phone';
import { qaControlView } from '../../test-support/fixtures/qaStates';
import { stubQaControlApi } from '../../test-support/stubQaControlApi';
import { POLL_STRIP_TEST_IDS } from '../../polls/testIds';
import { notesInView, previewCovered } from '../../test-support/remoteInView';
import { deckId, POLL_SLIDE, stubRemote } from '../../test-support/remoteLive';
import { TABLET_SIZES } from '../../test-support/tabletSizes';
import type { PresenterFile } from '../types';
import { HAND_OUT_CARD_TEST_IDS as CARD, HAND_OUT_STRIP_TEST_IDS as STRIP } from './testIds';

const sample = deckFiles.presenterFiles[0];
const file = (change: Partial<PresenterFile>): PresenterFile => ({ ...sample, ...change });
const PRESS = [`POST /${sample.id}/hand-out`];

// The card's or the strip's own box sits in the notes' cell (window) or above the strips (remote).
const box = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

async function expectAboveNotes(page: Page) {
  const card = await box(page, CARD.card);
  const notes = await box(page, 'presenter-notes');
  expect(card.y + card.height).toBeLessThanOrEqual(notes.y);
  expect(Math.abs(card.x - notes.x)).toBeLessThanOrEqual(1);
}

// With the notes hidden the card is on screen, with a size of its own.
async function hideNotes(page: Page) {
  await page.keyboard.press('n');
  await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
  await expectUncovered(page.getByTestId(CARD.press));
}

test('HandOutPlaces_InTheWideWindow_ShouldPutTheCardAboveTheNotes', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expectAboveNotes(page);
  await hideNotes(page);
});

for (const [name, size] of [
  ['upright', TABLET_SIZES.ipad11Upright],
  ['sideways', TABLET_SIZES.ipad11Sideways],
] as const) {
  test.describe(`tablet ${name}`, () => {
    test.use({ hasTouch: true, viewport: size });

    test('HandOutPlaces_OnATablet_ShouldPutTheCardAboveTheNotesOrInTheirPlace', async ({
      mount,
      page,
    }) => {
      const talk = await handOutHarness(page, { screen: 'presenter' });
      await mount(<AppRoutes />, talk.route);
      await talk.ready();

      await expectAboveNotes(page);
      const place = await box(page, 'presenter-notes');
      await hideNotes(page);
      const card = await box(page, CARD.card);
      // Upright the notes' place is below Now; sideways it is the right half.
      if (name === 'sideways') expect(card.x).toBeGreaterThanOrEqual(size.width / 2 - 12);
      else expect(card.y).toBeGreaterThanOrEqual(place.y - card.height - 12);
    });
  });
}

test.describe('tablet half open', () => {
  test.use({ hasTouch: true });
  test.afterEach(({ page }) => unfold(page));

  test('HandOutPlaces_WhenHalfOpen_ShouldPutTheCardInTheUpperHalf', async ({ mount, page }) => {
    const talk = await handOutHarness(page, { screen: 'presenter' });
    await foldHalfOpen(page, TABLET_SIZES.ipad13Half);
    await mount(<AppRoutes />, talk.route);
    await talk.ready();

    await expectAboveNotes(page);
    await hideNotes(page);
    const card = await box(page, CARD.card);
    expect(card.y + card.height).toBeLessThanOrEqual(TABLET_SIZES.ipad13Half.height / 2);
  });
});

test('HandOutPlaces_WithNothingAhead_ShouldTakeNoRoomInTheWindow', async ({ mount, page }) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await expect(page.getByTestId(CARD.card)).toBeVisible();
  // The notes start where their cell does once the card is gone.
  const gap = () =>
    page
      .getByTestId('presenter-notes')
      .evaluate(
        (notes) =>
          notes.getBoundingClientRect().top - notes.parentElement!.getBoundingClientRect().top,
      );
  expect(await gap()).toBeGreaterThan(40);

  talk.moveTo(FILE_SLIDE + 1);

  await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  expect(await gap()).toBe(0);
});

test.describe('tablet with nothing ahead', () => {
  test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Sideways });

  test('HandOutPlaces_WithTheNotesHiddenAndNothingAhead_ShouldGiveNowTheRoom', async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, { screen: 'presenter', slide: FILE_SLIDE + 1 });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await page.keyboard.press('n');
    await expect(page.getByTestId('presenter-notes')).toHaveCount(0);

    // Sideways without the notes, Now has the wider column.
    await expect
      .poll(async () => (await box(page, 'presenter-now')).width)
      .toBeGreaterThan(TABLET_SIZES.ipad11Sideways.width / 2);
    await expect(page.getByTestId(CARD.card)).toHaveCount(0);
  });
});

test('HandOutPlaces_OnTheLastSlide_ShouldShowWhatGoesWithIt', async ({ mount, page }) => {
  const last = presenterView().slides.length;
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    slide: last,
    files: [file({ slides: [last] })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.when)).toHaveText(['Hand out now']);
});

test('HandOutPlaces_WhenEnterFollowsATypedNumberOnHandOut_ShouldHandOutAndStay', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.keyboard.press('7');
  await expect(page.getByTestId('typed-slide')).toHaveText(/7/);
  // Off until the live session is read.
  await expect(page.getByTestId(CARD.press)).toBeEnabled();
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.press('Enter');

  await expect(page.getByTestId(CARD.given)).toBeVisible();
  expect(talk.writes).toEqual(PRESS);
  expect(talk.hub.updates).toEqual([]);
  await expect(page.getByTestId('typed-slide')).toHaveCount(0);
});

test('HandOutPlaces_WhenPressedTwiceBeforeTheAnswer_ShouldSendOnce', async ({ mount, page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const talk = await handOutHarness(page, { screen: 'presenter', answers: [{ held }] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  const press = page.getByTestId(CARD.press);

  await press.click();
  await expect(press).toHaveAttribute('aria-busy', 'true');
  await press.click({ force: true });
  release();

  await expect(page.getByTestId(CARD.given)).toBeVisible();
  expect(talk.writes).toEqual(PRESS);
});

test('HandOutPlaces_WhenTheReadAfterAPressFails_ShouldStillShowItHandedOut', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  talk.failReads();

  await page.getByTestId(CARD.press).click();
  await expect(page.getByTestId(CARD.given)).toBeVisible();
  talk.filesChanged();

  await expect(page.getByTestId('presenter-error')).toBeVisible();
  await expect(page.getByTestId(CARD.given)).toBeVisible();
});

test('HandOutPlaces_WhenAPressIsRefused_ShouldSayWhyAndWorkAgain', async ({ mount, page }) => {
  const talk = await handOutHarness(page, { screen: 'presenter', answers: ['not_live'] });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await page.getByTestId(CARD.press).click();
  await expect(page.getByTestId(CARD.message)).toHaveText(deckFiles.notLive.message);
  await page.getByTestId(CARD.press).click();

  await expect(page.getByTestId(CARD.given)).toBeVisible();
  await expect(page.getByTestId(CARD.message)).toHaveCount(0);
});

test('HandOutPlaces_WhenTheRefusalArrivesAfterTheSlideMoved_ShouldSayNothing', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: [file({ slides: [FILE_SLIDE, FILE_SLIDE + 1] })],
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/hand-out', async (route) => {
    await held;
    await route.fulfill({ status: 409, json: deckFiles.notLive });
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  const press = page.getByTestId(CARD.press);
  await press.click();

  talk.moveTo(FILE_SLIDE + 1);
  await expect(page.getByTestId('presenter-page')).toContainText(`${FILE_SLIDE + 1} / `);
  release();

  await expect(press).toHaveAttribute('aria-busy', 'false');
  await expect(page.getByTestId(CARD.message)).toHaveCount(0);
});

test('HandOutPlaces_BeforeTheSessionIsLive_ShouldKeepHandOutOff', async ({ mount, page }) => {
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    live: false,
    files: [sample, file({ id: 'df_paper', name: 'cards.pdf', audience: false })],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await expect(page.getByTestId(CARD.notLive)).toHaveCount(1);
  await expect(page.getByTestId(CARD.paper)).toHaveCount(1);
  await expect(page.getByTestId(CARD.press)).toBeDisabled();
  await page.getByTestId(CARD.press).click({ force: true });
  expect(talk.writes).toEqual([]);
});

const three = ['a', 'b', 'c'].map((letter) =>
  file({ id: `df_${letter}`, name: `${letter}.pdf`, note: 'One each.' }),
);
// One file's part of the window's card.
const row = (page: Page, name: string) => page.getByTestId(CARD.file).filter({ hasText: name });
const pressOf = (page: Page, name: string) => row(page, name).getByTestId(CARD.press);
const givenOf = (page: Page, name: string) => row(page, name).getByTestId(CARD.given);

test('HandOutPlaces_WhenTwoFilesAreRefused_ShouldSayWhyUnderEach', async ({ mount, page }) => {
  const held = new Promise<void>(() => {});
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: three.slice(0, 2),
    answers: ['not_live', 'not_live', { held }],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();

  await pressOf(page, 'a.pdf').click();
  await expect(row(page, 'a.pdf').getByTestId(CARD.message)).toHaveText(deckFiles.notLive.message);
  await pressOf(page, 'b.pdf').click();

  await expect(row(page, 'b.pdf').getByTestId(CARD.message)).toHaveText(deckFiles.notLive.message);
  await expect(page.getByTestId(CARD.message)).toHaveCount(2);

  // A press takes away its own file's message only.
  await pressOf(page, 'a.pdf').click();
  await expect(pressOf(page, 'a.pdf')).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByTestId(CARD.message)).toHaveCount(1);
  await expect(row(page, 'b.pdf').getByTestId(CARD.message)).toBeVisible();
});

test('HandOutPlaces_WhenANewSessionStarts_ShouldOfferHandOutAgain', async ({ mount, page }) => {
  const talk = await handOutHarness(page, { screen: 'presenter' });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  // Only what the window remembers can say it was handed out.
  talk.failReads();
  await page.getByTestId(CARD.press).click();
  await expect(page.getByTestId(CARD.given)).toBeVisible();

  talk.newSession();

  await expect(page.getByTestId(CARD.press)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(CARD.given)).toHaveCount(0);
});

test('HandOutPlaces_WhenAnEarlierSessionsAnswerArrivesLate_ShouldKeepTheNewMarks', async ({
  mount,
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const talk = await handOutHarness(page, {
    screen: 'presenter',
    files: three,
    answers: ['ok', { held }],
  });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  talk.failReads();
  await pressOf(page, 'c.pdf').click();
  await expect(givenOf(page, 'c.pdf')).toBeVisible();
  await pressOf(page, 'a.pdf').click();
  await expect(pressOf(page, 'a.pdf')).toHaveAttribute('aria-busy', 'true');

  talk.newSession();
  // The window has the new session once c.pdf is offered again.
  await expect(pressOf(page, 'c.pdf')).toBeVisible({ timeout: 15_000 });
  await pressOf(page, 'b.pdf').click();
  await expect(givenOf(page, 'b.pdf')).toBeVisible();
  release();

  await expect(pressOf(page, 'a.pdf')).toHaveAttribute('aria-busy', 'false');
  await expect(givenOf(page, 'b.pdf')).toBeVisible();
});

test('HandOutPlaces_WhenHandOutIsOff_ShouldLetEnterJumpToTheTypedSlide', async ({
  mount,
  page,
}) => {
  const talk = await handOutHarness(page, { screen: 'presenter', live: false });
  await mount(<AppRoutes />, talk.route);
  await talk.ready();
  await page.keyboard.press('7');
  await expect(page.getByTestId('typed-slide')).toHaveText(/7/);
  await page.getByTestId(CARD.press).focus();

  await page.keyboard.press('Enter');

  await expect.poll(() => talk.hub.updates.map((update) => update.slide)).toEqual([7]);
  expect(talk.writes).toEqual([]);
});

for (const count of [2, 3]) {
  test(`HandOutPlaces_With${count}FilesAndTheNotesHidden_ShouldGiveTheCardTheirPlace`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const talk = await handOutHarness(page, {
      screen: 'presenter',
      files: three.slice(0, count),
    });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await page.keyboard.press('n');
    await expect(page.getByTestId('presenter-notes')).toHaveCount(0);
    await expect(page.getByTestId(CARD.press)).toHaveCount(count);

    // The whole card is drawn: its box has nothing to scroll, and the last button is on top.
    await expect
      .poll(() =>
        page
          .getByTestId(CARD.card)
          .evaluate((card) => card.parentElement!.scrollHeight - card.parentElement!.clientHeight),
      )
      .toBe(0);
    await expectUncovered(page.getByTestId(CARD.press).last());
  });
}

for (const [name, size] of [
  ['upright', TABLET_SIZES.ipad11Upright],
  ['sideways', TABLET_SIZES.ipad11Sideways],
] as const) {
  test.describe(`tablet ${name}, handed out and not read again`, () => {
    test.use({ hasTouch: true, viewport: size });

    test('HandOutPlaces_WithTheNotesHidden_ShouldLeaveNoPlaceForWhatIsGiven', async ({
      mount,
      page,
    }) => {
      const talk = await handOutHarness(page, {
        screen: 'presenter',
        files: [file({ slides: [FILE_SLIDE, FILE_SLIDE + 2] })],
      });
      await mount(<AppRoutes />, talk.route);
      await talk.ready();
      await hideNotes(page);
      // The notes' cell, which the card is in.
      const cell = page.getByTestId(CARD.card).locator('xpath=../..');
      const handle = (await cell.elementHandle())!;
      talk.failReads();
      await page.getByTestId(CARD.press).click();
      await expect(page.getByTestId(CARD.given)).toBeVisible();
      expect(await handle.isVisible()).toBe(true);

      talk.moveTo(FILE_SLIDE + 1);

      await expect(page.getByTestId(CARD.card)).toHaveCount(0);
      // Out of sight and out of the grid, and not removed: its status line is still read out.
      await expect.poll(() => handle.boundingBox()).toMatchObject({ width: 1, height: 1 });
    });
  });
}

test.describe('on the remote', () => {
  test.use(PHONE);

  test('HandOutPlaces_OnTheRemote_ShouldShowAboveTheStripsAndTakeNoRoomWhenEmpty', async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, { screen: 'remote' });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    const strip = page.getByTestId(STRIP.strip);
    await expect(strip).toBeVisible();
    expect(await strip.evaluate((s) => s.nextElementSibling?.tagName)).toBe('FIELDSET');
    const above = () => strip.evaluate((s) => s.closest('fieldset') === null);
    expect(await above()).toBe(true);

    talk.moveTo(FILE_SLIDE + 1);

    await expect(strip).toHaveCount(0);
  });

  test('HandOutPlaces_WhenAnotherPhoneHasControl_ShouldShowTheStripWithHandOutOff', async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, { screen: 'remote' });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await expect(page.getByTestId(STRIP.press)).toBeEnabled();

    talk.hub.pushPresentationControl(presentationControl());

    await expect(page.getByTestId(STRIP.press)).toBeDisabled();
    await expect(page.getByTestId(STRIP.name)).toHaveText(sample.name);
  });

  test('HandOutPlaces_WhenTheRemoteWasOffline_ShouldShowTheHandOutItMissed', async ({
    mount,
    page,
  }) => {
    const talk = await handOutHarness(page, { screen: 'remote' });
    await mount(<AppRoutes />, talk.route);
    await talk.ready();
    await expect(page.getByTestId(STRIP.press)).toBeVisible();
    const joins = talk.hub.joined.length;
    // No event reaches this phone: only the read after its next join can tell it.
    talk.handOutElsewhere(sample.id);

    talk.hub.drop();

    await expect.poll(() => talk.hub.joined.length, { timeout: 15_000 }).toBeGreaterThan(joins);
    await expect(page.getByTestId(STRIP.given)).toBeVisible();
  });
});

const notes = 'Keep each slice under a week.\n'.repeat(12);

// A card, a timed poll's strip and a countdown's, and with `questions` theirs too.
async function remoteWithAFile(page: Page, questions: boolean) {
  const hub = await stubRemote(page, true);
  if (!questions)
    await stubQaControlApi(page, deckId, {
      control: qaControlView('live', { live: false, questions: [] }),
    });
  const view = presenterView();
  view.slides[POLL_SLIDE - 1].notes = notes;
  await page.route(`**/api/decks/${deckId}/presenter`, (route) =>
    route.fulfill({ json: { ...view, files: [file({ slides: [POLL_SLIDE] })] } }),
  );
  return hub;
}

async function showEverything(page: Page, hub: Awaited<ReturnType<typeof stubRemote>>, n: number) {
  await expect(page.getByTestId(POLL_STRIP_TEST_IDS.fold)).toContainText('s left');
  hub.pushState({
    ...presentationState({ slide: POLL_SLIDE, timer: { state: 'paused', elapsedMs: 760000 } }),
    seq: undefined,
    countdown: runningWith(18 * 60_000),
  });
  await expect(page.getByTestId(STRIP.press)).toBeVisible();
  await expect(page.locator('fieldset > section')).toHaveCount(n);
  await fontsLoaded(page);
}

test.describe('on a short phone with other strips', () => {
  test.use({ hasTouch: true });

  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [390, 664],
  ]) {
    for (const [questions, lines] of [
      [false, 2],
      [true, width === 320 ? 1 : 2],
    ] as const) {
      test(`HandOutPlaces_At${width}x${height}${questions ? 'WithQuestions' : ''}_ShouldShow${lines}LinesOfNotes`, async ({
        mount,
        page,
      }) => {
        await page.setViewportSize({ width, height });
        const hub = await remoteWithAFile(page, questions);
        await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
        await showEverything(page, hub, questions ? 3 : 2);

        await expect
          .poll(async () => (await notesInView(page)).lines)
          .toBeGreaterThanOrEqual(lines);
        await expectUncovered(page.getByTestId('speaker-next'));
        await expectUncovered(page.getByTestId(STRIP.press));
        expect(await previewCovered(page)).toBe(0);
        await expectNoSidewaysScroll(page);
      });
    }
  }

  test('HandOutPlaces_At320x568With200PercentText_ShouldLeaveTwoLinesOfNotes', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const hub = await remoteWithAFile(page, false);
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await showEverything(page, hub, 2);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await page.getByTestId('speaker-notes').scrollIntoViewIfNeeded();

    await expect.poll(async () => (await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
    await expectUncovered(page.getByTestId('speaker-next'));
    const strip = await box(page, STRIP.strip);
    expect(strip.x + strip.width).toBeLessThanOrEqual(320);
  });

  test('HandOutPlaces_WithTheScreenBlack_ShouldKeepTheNoticeUnderTheSlide', async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const hub = await remoteWithAFile(page, false);
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await showEverything(page, hub, 2);
    hub.pushState({
      ...presentationState({ slide: POLL_SLIDE, black: true }),
      seq: undefined,
      countdown: runningWith(18 * 60_000),
    });

    const notice = page.getByTestId('speaker-black-notice');
    await expect(notice).toBeVisible();
    const at = await box(page, 'speaker-black-notice');
    const slide = await box(page, 'speaker-now');
    const next = await box(page, 'speaker-next-row');
    expect(at.y).toBeGreaterThanOrEqual(slide.y + slide.height);
    expect(at.y + at.height).toBeLessThanOrEqual(next.y);
  });
});
