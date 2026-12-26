import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import responses from '@contracts/screens/open-response-control.json' with { type: 'json' };
import { AppRoutes } from '../AppRoutes';
import type { PresenterView } from '../api/types';
import { POLL_SLIDE_TEST_IDS as POLL } from '../polls/testIds';
import type { PollControlView } from '../polls/types';
import { OPEN_PRESENTER_IDS as PANEL } from '../openResponses/presenter/testIds';
import { QA_CARD_TEST_IDS } from '../qa/testIds';
import { settle } from '../test-support/gate';
import { guestView } from '../test-support/fixtures/guestStates';
import { LAYOUT_SLOTS } from '../test-support/fixtures/layoutSlots';
import { pollControlView } from '../test-support/fixtures/pollStates';
import { presentationState, presenterView } from '../test-support/fixtures/presenting';
import { qaControlView } from '../test-support/fixtures/qaStates';
import { me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { pushPollControl, stubPollControlApi } from '../test-support/stubPollControlApi';
import { stubQaControlApi } from '../test-support/stubQaControlApi';

// The Now preview in the presenter window and on the phone remote shows the live polls and questions the room sees. The
// talk is on slide 8, made a poll slide here.
const base = presenterView();
const deckId = base.id;
const view: PresenterView = {
  ...base,
  slides: base.slides.map((slide) =>
    slide.number === 8
      ? { ...slide, layout: 'poll', steps: 0, slots: structuredClone(LAYOUT_SLOTS.poll) }
      : slide,
  ),
};
const liveView = {
  live: true,
  joinedCount: 12,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
  code: view.join.code,
  codeLabel: view.join.codeLabel,
  joinUrl: view.join.joinUrl,
  hostLabel: view.join.hostLabel,
};

// Open, with results only after it closes: the room sees no counts yet, though the presenter's panel does.
const hidden = (): PollControlView => {
  const open = pollControlView('open', { slide: 8 });
  return {
    ...open,
    roomSeesCounts: false,
    settings: { ...open.settings, results: 'afterClose' },
  };
};

test.beforeEach(async ({ page }) => {
  await page.route(`**${view.look.logo!.url}`, (r) =>
    r.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

async function open(page: Page) {
  const hub = await stubDeckHub(page, {
    presentation: {
      state: presentationState({ slide: 8, step: 0, timer: { state: 'paused', elapsedMs: 0 } }),
    },
    audience: { state: guestView('live').state },
  });
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: { json: view },
    [`/api/decks/${deckId}/live`]: { json: liveView },
  });
  const polls = await stubPollControlApi(page, deckId, { polls: [hidden()] });
  await stubQaControlApi(page, deckId, { control: qaControlView('live') });
  return { hub, polls };
}

test('RoomScreen_WhenPollAndQuestionAreLive_ShouldShowInThePresenterNowPreviewOnly', async ({
  mount,
  page,
}) => {
  const { hub, polls } = await open(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
  const now = page.getByTestId('presenter-now');

  await expect(now.getByTestId(POLL.state)).toHaveText('Open');
  await expect(now.getByTestId(POLL.answered)).toContainText('answers');
  // The room can't see the counts yet, so neither does the preview.
  await expect(now.getByTestId(POLL.hiddenNote)).toBeVisible();
  await expect(now.getByTestId(POLL.rows)).not.toContainText('%');
  // The question on screen, over the slide, and only in Now.
  await expect(now.getByTestId(QA_CARD_TEST_IDS.card)).toBeVisible();
  await expect(page.getByTestId(QA_CARD_TEST_IDS.card)).toHaveCount(1);
  // One watch for the live chip and each control provider, and one read of the poll: the preview asks for nothing of its own.
  await settle(page, 300);
  expect(hub.watches).toEqual([deckId, deckId, deckId, deckId]);
  expect(polls.calls.filter((call) => call.call === 'read')).toHaveLength(1);

  pushPollControl(hub, {
    ...pollControlView('open', { slide: 8, roomSeesCounts: true }),
    seq: 1000,
  });
  await expect(now.getByTestId(POLL.rows)).toContainText('%');
  // Nothing in the preview takes focus or clicks.
  await expect(now.getByTestId('presenter-thumb')).toHaveAttribute('inert', '');
});

for (const [layout, sample, shown, hiddenEntry] of [
  ['word-cloud', responses.wordCloud, 'Focused', 'Rubbish'],
  ['open-text', responses.openText, 'Pairing on the risky changes', 'Nothing, it is all fine'],
] as const) {
  test(`RoomScreen_When${layout}IsLive_ShouldShowOnlyTheVisibleEntriesInNow`, async ({
    mount,
    page,
  }) => {
    await open(page);
    await stubApi(page, {
      '/api/me': { json: me },
      [`/api/decks/${deckId}/presenter`]: {
        json: {
          ...view,
          slides: view.slides.map((slide) =>
            slide.number === 8
              ? { ...slide, layout, slots: structuredClone(LAYOUT_SLOTS[layout]) }
              : slide,
          ),
        },
      },
      [`/api/decks/${deckId}/live`]: { json: liveView },
      [`/api/decks/${deckId}/slides/8/response`]: { json: { ...sample, phase: 'open' } },
    });
    await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });
    const now = page.getByTestId('presenter-now');

    await expect(now).toContainText(shown);
    await expect(now).not.toContainText(hiddenEntry);
    // The presenter's panel lists both, under the same green Open pill as a poll.
    await expect(page.getByTestId(PANEL.panel)).toContainText(hiddenEntry);
    await expect(page.getByTestId(PANEL.phase)).toHaveCSS('color', 'rgb(134, 239, 172)');
  });
}

test('RoomScreen_WhenPollIsLive_ShouldShowInThePhoneRemotesPreview', async ({ mount, page }) => {
  await open(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/remote/${deckId}` } });
  const now = page.getByTestId('speaker-now');

  await expect(now.getByTestId(POLL.state)).toHaveText('Open');
  await expect(now.getByTestId(POLL.rows)).not.toContainText('%');
  await expect(now.getByTestId(QA_CARD_TEST_IDS.card)).toBeVisible();
});

test('RoomScreen_WhenAnAnswerIsLong_ShouldKeepItsHideButtonOnScreen', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  const long = structuredClone(responses.openText);
  long.entries[0].text = 'Smaller stories so that review is quick and calm '.repeat(4).trim();
  await stubApi(page, {
    '/api/me': { json: me },
    [`/api/decks/${deckId}/presenter`]: {
      json: {
        ...view,
        slides: view.slides.map((slide) =>
          slide.number === 8
            ? { ...slide, layout: 'open-text', slots: structuredClone(LAYOUT_SLOTS['open-text']) }
            : slide,
        ),
      },
    },
    [`/api/decks/${deckId}/live`]: { json: liveView },
    [`/api/decks/${deckId}/slides/8/response`]: { json: { ...long, phase: 'open' } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${deckId}/present` } });

  const hide = page.getByTestId(PANEL.hide(long.entries[0].number));
  await expect(hide).toBeVisible();
  const box = (await hide.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1280);
});
