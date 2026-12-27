import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { CAPTIONS_TEST_IDS as IDS } from '../captions/testIds';
import { guestView } from '../test-support/fixtures/guestStates';
import { pollControlView } from '../test-support/fixtures/pollStates';
import {
  livePresentations,
  presentationControl,
  presentationState,
  presenterView,
} from '../test-support/fixtures/presenting';
import { HistoryButtons } from '../test-support/HistoryButtons';
import { LocationProbe } from '../test-support/LocationProbe';
import { stubPollControlApi } from '../test-support/stubPollControlApi';
import { stubQaControlApi } from '../test-support/stubQaControlApi';
import { QA_STRIP_TEST_IDS as QA } from '../qa/testIds';
import { PHONE } from '../test-support/phone';
import { POLL_STRIP_TEST_IDS as POLL } from '../polls/testIds';
import { me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';

// The web phone speaker page when another phone holds control (SW-884 D41).
const view = presenterView();
const deckId = view.id;
const route = { hooksConfig: { route: `/remote/${deckId}` } };

async function open(page: Page) {
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({ timer: { state: 'paused', elapsedMs: 760000 } }),
    },
  });
  return hub;
}

const live = (page: Page) =>
  expect(page.getByTestId('speaker-status')).toHaveAttribute('data-status', 'live');

test('SpeakerPage_WhenAnotherPhoneHoldsControl_ShouldShowBannerAndDisableControls', async ({
  mount,
  page,
}) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId(IDS.controlBanner)).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();

  hub.pushPresentationControl({ ...presentationControl(), deckId });

  await expect(page.getByTestId(IDS.controlBanner)).toContainText('Sam Lee took control');
  await expect(page.getByTestId(IDS.controlBannerName)).toHaveText('Sam Lee');
  await expect(page.getByTestId(IDS.controlTakeControl)).toHaveText('Take control');
  await expect(page.getByTestId('speaker-next')).toBeDisabled();
  await expect(page.getByTestId('speaker-previous')).toBeDisabled();
});

test('SpeakerPage_WhenTakeControlTapped_ShouldCallTheHubAndEnableControls', async ({
  mount,
  page,
}) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);
  hub.pushPresentationControl({ ...presentationControl(), deckId });
  await page.getByTestId(IDS.controlTakeControl).click();

  await expect.poll(() => hub.takeControls).toEqual([deckId]);
  await expect(page.getByTestId(IDS.controlBanner)).toHaveCount(0);
  await expect(page.getByTestId('speaker-next')).toBeEnabled();
});

test('SpeakerPage_WhenCallRefusedNotInControl_ShouldShowNoError', async ({ mount, page }) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);

  hub.fail('UpdatePresentation', 'not_in_control');
  await page.getByTestId('speaker-next').click();

  await expect.poll(() => hub.updates).toHaveLength(1);
  await expect(page.getByTestId('speaker-error')).toHaveCount(0);
});

const LIST = '/api/presentations';

// The pick page, then the speaker page behind a tap on the card, with the hub answering for the deck.
async function openFromPick(page: Page, mount: Parameters<Parameters<typeof test>[2]>[0]['mount']) {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { json: livePresentations() },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ timer: { state: 'paused', elapsedMs: 760000 } }) },
  });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: '/remote' } },
  );
  return hub;
}

test('SpeakerPage_WhenOpenedFromThePickPage_ShouldTakeControlOnceAfterTheFirstJoin', async ({
  mount,
  page,
}) => {
  const hub = await openFromPick(page, mount);
  await page.getByTestId('remote-live-control').first().click();

  await live(page);
  await expect(page.getByTestId('location')).toHaveText(`/remote/${deckId}`);
  await expect.poll(() => hub.takeControls).toEqual([deckId]);
  expect(hub.presentationJoins).toHaveLength(1);
});

test('SpeakerPage_WhenOpenedByUrl_ShouldNotTakeControl', async ({ mount, page }) => {
  const hub = await open(page);
  await mount(<AppRoutes />, route);
  await live(page);

  // The hub's first answer to a join has been seen; a take would have been sent by now.
  await expect(page.getByTestId('speaker-next')).toBeEnabled();
  expect(hub.takeControls).toEqual([]);
});

test('SpeakerPage_WhenRejoinedAfterAPickTap_ShouldNotTakeControlAgain', async ({ mount, page }) => {
  const hub = await openFromPick(page, mount);
  await page.getByTestId('remote-live-control').first().click();
  await live(page);
  await expect.poll(() => hub.takeControls).toEqual([deckId]);

  hub.drop();
  await expect.poll(() => hub.presentationJoins.length).toBe(2);
  await live(page);

  expect(hub.takeControls).toEqual([deckId]);
});

test('SpeakerPage_WhenAnotherPhoneHoldsControl_ShouldDisableEveryMutatingControlButTakeControl', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({
        slide: 9,
        step: 0,
        timer: { state: 'paused', elapsedMs: 760000 },
      }),
    },
    audience: { state: guestView('live').state },
  });
  await stubPollControlApi(page, deckId, { polls: [pollControlView('draft', { slide: 9 })] });
  await mount(<AppRoutes />, route);
  await live(page);
  await expect(page.getByTestId(POLL.fold)).toBeEnabled();

  hub.pushPresentationControl({ ...presentationControl(), deckId });

  await expect(page.getByTestId(IDS.controlBanner)).toBeVisible();
  for (const id of [
    'speaker-timer',
    'speaker-next',
    'speaker-previous',
    'speaker-slides',
    'speaker-skip',
    'speaker-blackout',
    POLL.fold,
  ]) {
    await expect(page.getByTestId(id), id).toBeDisabled();
  }
  await expect(page.getByTestId(IDS.controlTakeControl)).toBeEnabled();
  await expect(page.getByTestId(IDS.controlTakeControl)).toBeFocused();
});

test('SpeakerPage_WhenReopenedFromHistoryAfterAPickTap_ShouldNotTakeControlAgain', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [LIST]: { json: livePresentations() },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ timer: { state: 'paused', elapsedMs: 760000 } }) },
  });
  await mount(
    <LocationProbe>
      <AppRoutes />
      <HistoryButtons />
    </LocationProbe>,
    { hooksConfig: { route: '/remote' } },
  );
  await page.getByTestId('remote-live-control').first().click();
  await live(page);
  await expect.poll(() => hub.takeControls).toEqual([deckId]);

  await page.getByTestId('history-back').click();
  await expect(page.getByTestId('location')).toHaveText('/remote');
  await page.getByTestId('history-forward').click();
  await expect(page.getByTestId('location')).toHaveText(`/remote/${deckId}`);
  await live(page);
  await expect.poll(() => hub.presentationJoins.length).toBe(2);

  // The replace that cleared the state left the entry without it: the second visit is like a reload.
  expect(hub.takeControls).toEqual([deckId]);
});

test('SpeakerPage_WhenAnotherPhoneTakesControlWithTheQuestionsSheetOpen_ShouldCloseItAndFocusTakeControl', async ({
  mount,
  page,
}) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
  });
  const hub = await stubDeckHub(page, {
    presentation: { state: presentationState({ timer: { state: 'paused', elapsedMs: 0 } }) },
    audience: { state: guestView('live').state },
  });
  await stubPollControlApi(page, deckId, { polls: [] });
  await stubQaControlApi(page, deckId);
  await mount(<AppRoutes />, route);
  await live(page);
  await page.getByTestId(QA.fold).click();
  await page.getByTestId(QA.all).click();
  await expect(page.getByTestId(QA.sheet)).toBeVisible();

  hub.pushPresentationControl({ ...presentationControl(), deckId });

  await expect(page.getByTestId(QA.sheet)).toHaveCount(0);
  await expect(page.getByTestId(IDS.controlTakeControl)).toBeFocused();
  // Not forced: a sheet still up would take the tap.
  await page.getByTestId(IDS.controlTakeControl).click();
  await expect.poll(() => hub.takeControls).toEqual([deckId]);
});

test.describe('on a phone', () => {
  test.use(PHONE);

  for (const holder of ['this', 'another'] as const) {
    test(`SpeakerPage_WhenTheNoteIsClosedAnd${holder === 'this' ? 'This' : 'Another'}PhoneHasControl_ShouldKeepTheFocus`, async ({
      mount,
      page,
    }) => {
      const hub = await open(page);
      await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
      await live(page);
      if (holder === 'another') {
        hub.pushPresentationControl({ ...presentationControl(), deckId });
        await expect(page.getByTestId(IDS.controlBanner)).toBeVisible();
      }

      await page
        .getByTestId('presenter-window-note')
        .getByRole('button', { name: 'Close' })
        .click();

      await expect(page.getByTestId('presenter-window-note')).toHaveCount(0);
      await expect(
        holder === 'this'
          ? page.getByTestId('speaker-next')
          : page.getByTestId(IDS.controlTakeControl),
      ).toBeFocused();
    });
  }
});
