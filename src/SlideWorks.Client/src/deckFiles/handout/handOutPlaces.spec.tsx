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
import { notesInView } from '../../test-support/remoteInView';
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

// A card, a timed poll's strip and a countdown's.
async function remoteWithAFile(page: Page) {
  const hub = await stubRemote(page, true);
  // No questions: they would be a third strip.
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

for (const scale of [100, 200]) {
  test(`HandOutPlaces_At320x568With${scale}PercentText_ShouldLeaveTwoLinesOfNotes`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    const hub = await remoteWithAFile(page);
    await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
    await expect(page.getByTestId(POLL_STRIP_TEST_IDS.fold)).toContainText('s left');
    hub.pushState({
      ...presentationState({ slide: POLL_SLIDE, timer: { state: 'paused', elapsedMs: 760000 } }),
      seq: undefined,
      countdown: runningWith(18 * 60_000),
    });
    await expect(page.getByTestId(STRIP.press)).toBeVisible();
    await expect(page.locator('fieldset > section')).toHaveCount(2);
    await fontsLoaded(page);
    await page.addStyleTag({ content: `html { font-size: ${scale}% }` });
    if (scale > 100) await page.getByTestId('speaker-notes').scrollIntoViewIfNeeded();

    await expect.poll(async () => (await notesInView(page)).lines).toBeGreaterThanOrEqual(2);
    await expectUncovered(page.getByTestId('speaker-next'));
    if (scale === 100) await expectNoSidewaysScroll(page);
    const strip = await box(page, STRIP.strip);
    expect(strip.x + strip.width).toBeLessThanOrEqual(320);
  });
}
