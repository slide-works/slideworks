import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { JoinProvider } from '../slides/JoinContext';
import { feedbackStates } from '../test-support/feedbackStates';
import { sampleDeck } from '../test-support/fixtures/screens';
import { settle } from '../test-support/gate';
import { mountPlayer } from '../test-support/mountPlayer';
import { expectNoSidewaysScroll, PHONE, SIDEWAYS, SMALL_PHONE } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { stubDeckHub } from '../test-support/stubDeckHub';
import type { FeedbackThread } from '../feedback/useFeedback';
import { Player, type AudienceControl } from './Player';

// The reviewer's feedback in the player (SW-2070 D2): a button in the bar, and the panel it opens. sampleDeck can be
// commented on and isn't the viewer's own. A talk going live under an open panel is in PlayerPage.spec.tsx, where the
// page learns of it.
const button = (page: Page) => page.getByTestId('player-feedback-button');
const panel = (page: Page) => page.getByTestId('player-feedback-panel');
const list = (page: Page) => page.getByTestId('feedback-list-scroller');
const path = `/api/decks/${sampleDeck.id}/feedback`;

const thread = (id: string, body = 'The chart on this slide is hard to read.'): FeedbackThread => ({
  ...feedbackStates[1],
  id,
  body,
  replies: [],
});

const many = Array.from({ length: 15 }, (_, i) => ({
  ...feedbackStates[i % 2 === 0 ? 0 : 1],
  id: `fb-${i + 1}`,
  body: `Comment ${i + 1}: the labels are too small to read from the back row.`,
}));

// Answers the deck's feedback and counts how often it is asked for.
async function stubFeedback(page: Page, slides: { slide: number; threads: FeedbackThread[] }[]) {
  const reads = { count: 0 };
  await page.route(`**${path}`, (route) => {
    if (route.request().method() === 'GET') reads.count += 1;
    return route.fulfill({ json: { slides } });
  });
  return reads;
}

async function open(page: Page) {
  await button(page).click();
  await expect(panel(page)).toBeVisible();
}

const boxOf = async (page: Page, testId: string) => (await page.getByTestId(testId).boundingBox())!;

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
  await page.evaluate(() => window.history.replaceState(null, '', '#1'));
});

test('Player_WhenTheViewerCanComment_ShouldOpenAndCloseTheFeedbackFromItsButton', async ({
  mount,
  page,
}) => {
  await stubFeedback(page, [{ slide: 1, threads: feedbackStates }]);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  // Closed: the count of open threads (neither not taken nor resolved) and nothing else, with the whole stage.
  await expect(button(page)).toHaveText('Feedback2');
  await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(panel(page)).toHaveCount(0);
  expect((await boxOf(page, 'player-stage')).width).toBe(page.viewportSize()!.width);

  // By keyboard: Space opens it and doesn't move the slide.
  await button(page).focus();
  await page.keyboard.press('Space');
  await expect(panel(page)).toBeVisible();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
  expect(await button(page).getAttribute('aria-controls')).toBe(
    await panel(page).getAttribute('id'),
  );
  await expect(page.getByTestId('slide-1')).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(panel(page)).toHaveCount(0);
});

test('Player_WhenCanCommentIsFalse_ShouldShowNoFeedbackAndAskForNone', async ({ mount, page }) => {
  const reads = await stubFeedback(page, []);
  const player = await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await expect(button(page)).toBeVisible();
  await expect.poll(() => reads.count).toBe(1);

  await player.update(<Player deck={{ ...sampleDeck, canComment: false }} />);
  await expect(button(page)).toHaveCount(0);
  await player.update(<Player deck={{ ...sampleDeck, isOwner: true }} />);
  await expect(button(page)).toHaveCount(0);
  expect(reads.count).toBe(1);
});

test('Player_WhenTheSlideChanges_ShouldStayOpenWithThatSlidesThreads', async ({ mount, page }) => {
  await stubFeedback(page, [
    { slide: 1, threads: [thread('fb-1')] },
    { slide: 2, threads: [thread('fb-2'), thread('fb-3')] },
  ]);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await open(page);
  await expect(page.getByTestId('feedback-thread-fb-1')).toBeVisible();
  await page.getByTestId('feedback-composer-new-field').fill('Meant for slide 1');

  await page.evaluate(() => {
    window.location.hash = '2';
  });

  await expect(page.getByTestId('feedback-thread-fb-2')).toBeVisible();
  await expect(page.getByTestId('feedback-thread-fb-1')).toHaveCount(0);
  await expect(page.getByTestId('player-feedback-count')).toHaveText('2');
  await expect(page.getByTestId('feedback-composer-new-field')).toHaveValue('');
});

test('Player_WhenAFeedbackChangedEventArrives_ShouldRefetch', async ({ mount, page }) => {
  const reads = await stubFeedback(page, []);
  const hub = await stubDeckHub(page);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await expect.poll(() => reads.count).toBe(1);
  // The push needs the deck joined on the hub connection first, or it has nowhere to send to.
  await expect.poll(() => hub.joined).toEqual([sampleDeck.id]);

  hub.push({ type: 'feedbackChanged', deckId: sampleDeck.id });

  await expect.poll(() => reads.count).toBe(2);
});

// Every place the slides are shown to a room. Each one starts from the open panel, so its absence means something.
const audience: AudienceControl = {
  position: { slide: 1, step: 0 },
  live: true,
  driven: false,
  black: false,
  skipDeepDives: false,
  send: () => {},
};
const inRoom = (live: boolean, following?: AudienceControl) => (
  <JoinProvider deckId={sampleDeck.id} join={{ ...sampleDeck.join, live }} owner={false}>
    <Player deck={sampleDeck} audience={following} />
  </JoinProvider>
);

for (const [name, after] of [
  ['TheDeckGoesLive', inRoom(true)],
  ['ItFollowsThePresentation', inRoom(false, audience)],
] as const) {
  test(`Player_When${name}_ShouldTakeAwayTheButtonAndTheOpenPanel`, async ({ mount, page }) => {
    const reads = await stubFeedback(page, [{ slide: 1, threads: feedbackStates }]);
    const player = await mountPlayer(mount, page, inRoom(false));
    await open(page);
    await expect(page.getByTestId('feedback-list-rows')).toBeVisible();
    const before = reads.count;

    await player.update(after);

    await expect(panel(page)).toHaveCount(0);
    await expect(button(page)).toHaveCount(0);
    expect((await boxOf(page, 'player-stage')).width).toBe(page.viewportSize()!.width);
    await settle(page);
    expect(reads.count).toBe(before);
  });
}

test('Player_InFullscreen_ShouldTakeAwayTheFeedbackAndBringItBackAfter', async ({
  mount,
  page,
}) => {
  await stubFeedback(page, []);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await open(page);

  await page.getByTestId('player-fullscreen').click();
  await expect(panel(page)).toHaveCount(0);
  await expect(button(page)).toHaveCount(0);

  await page.getByTestId('player-fullscreen').click();
  await expect(panel(page)).toBeVisible();
});

test('Player_WhenPrinted_ShouldLeaveOutTheFeedback', async ({ mount, page }) => {
  await stubFeedback(page, []);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await open(page);

  await page.emulateMedia({ media: 'print' });

  await expect(panel(page)).toBeHidden();
  await expect(button(page)).toBeHidden();
});

for (const [name, use] of [
  ['ADesktop', { viewport: { width: 1280, height: 720 } }],
  ['APhone', PHONE],
  ['ASmallPhone', SMALL_PHONE],
  ['APhoneHeldSideways', SIDEWAYS],
] as const) {
  test.describe(name, () => {
    test.use(use);

    test(`Player_WhenThereAreManyComments_ShouldScrollThemInsideThePanelOn${name}`, async ({
      mount,
      page,
    }) => {
      await stubFeedback(page, [
        { slide: 1, threads: [thread('fb-only')] },
        { slide: 2, threads: many },
      ]);
      await mountPlayer(mount, page, <Player deck={sampleDeck} />);
      await open(page);
      await expect(page.getByTestId('feedback-thread-fb-only')).toBeVisible();
      const stage = await boxOf(page, 'player-stage');

      await page.evaluate(() => {
        window.location.hash = '2';
      });
      await expect(page.getByTestId('feedback-thread-fb-15')).toBeAttached();

      // The list overflows, and only the list: the stage is as it was, and the player is still one screen.
      const sizes = await list(page).evaluate((e) => [e.scrollHeight, e.clientHeight]);
      expect(sizes[0]).toBeGreaterThan(sizes[1] * 2);
      expect(await boxOf(page, 'player-stage')).toEqual(stage);
      const { width, height } = page.viewportSize()!;
      expect(await boxOf(page, 'player')).toEqual({ x: 0, y: 0, width, height });
      for (const id of ['player', 'player-feedback-panel']) {
        expect(
          await page.getByTestId(id).evaluate((e) => e.scrollHeight - e.clientHeight),
        ).toBeLessThanOrEqual(0);
      }
      await expectNoSidewaysScroll(page);

      // The box for a new comment stays at the foot, and the last comment can be scrolled to.
      const submit = page.getByTestId('feedback-composer-new-submit');
      await expect(page.getByTestId('feedback-composer-new-field')).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('feedback-thread-fb-15')).not.toBeInViewport();
      await list(page).evaluate((e) => e.scrollTo(0, e.scrollHeight));
      await expect(page.getByTestId('feedback-thread-fb-15-reply')).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
    });
  });
}

test('Player_WhenACommentIsAddedToALongList_ShouldScrollToIt', async ({ mount, page }) => {
  let threads = many;
  await page.route(`**${path}`, (route) => {
    if (route.request().method() === 'POST') threads = [...many, thread('fb-mine', 'My comment')];
    return route.fulfill({ json: { slides: [{ slide: 1, threads }] } });
  });
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await open(page);
  await expect(page.getByTestId('feedback-thread-fb-15')).toBeAttached();

  await page.getByTestId('feedback-composer-new-field').fill('My comment');
  await page.getByTestId('feedback-composer-new-submit').click();

  await expect(page.getByTestId('feedback-thread-fb-mine-body')).toBeInViewport({ ratio: 1 });
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Player_OnAPhone_ShouldOpenTheFeedbackUnderTheControlBar', async ({ mount, page }) => {
    await stubFeedback(page, [{ slide: 1, threads: feedbackStates.slice(0, 1) }]);
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);
    await expect(panel(page)).toHaveCount(0);
    await open(page);

    const bar = await boxOf(page, 'player-controls');
    const under = await boxOf(page, 'player-feedback-panel');
    expect(under.y).toBeCloseTo(bar.y + bar.height, 0);
    expect(under.width).toBe(360);
    // The slide still has the whole width.
    expect((await boxOf(page, 'player-canvas')).width).toBeCloseTo(360, 0);
  });

  test('screenshot: feedback open on a phone', async ({ mount, page }) => {
    await stubFeedback(page, [{ slide: 1, threads: feedbackStates.slice(0, 1) }]);
    await mountPlayer(mount, page, <Player deck={{ ...sampleDeck, sharedWithMe: true }} />);
    await open(page);
    await expect(page.getByTestId('feedback-thread-fb-waiting')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('player')).toHaveScreenshot('player-feedback-phone.png');
  });

  test('screenshot: feedback closed on a phone', async ({ mount, page }) => {
    await stubFeedback(page, [{ slide: 1, threads: feedbackStates }]);
    await mountPlayer(mount, page, <Player deck={{ ...sampleDeck, sharedWithMe: true }} />);
    await expect(page.getByTestId('player-feedback-count')).toHaveText('2');
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('player')).toHaveScreenshot('player-feedback-phone-closed.png');
  });
});

test.describe('on a phone held sideways', () => {
  test.use(SIDEWAYS);

  test('screenshot: feedback beside the slide on a phone held sideways', async ({
    mount,
    page,
  }) => {
    await stubFeedback(page, [{ slide: 1, threads: many }]);
    await mountPlayer(mount, page, <Player deck={{ ...sampleDeck, sharedWithMe: true }} />);
    await open(page);
    await expect(page.getByTestId('feedback-thread-fb-1')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('player')).toHaveScreenshot('player-feedback-sideways.png');
  });
});

for (const [name, threads, height] of [
  ['player-feedback-states', feedbackStates, 1100],
  ['player-feedback-many', many, 720],
] as const) {
  test(`screenshot: ${name}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 1280, height });
    await stubFeedback(page, [{ slide: 1, threads: [...threads] }]);
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);
    await open(page);
    await expect(page.getByTestId('feedback-list-rows')).toBeVisible();
    // Part of the way down, so the picture shows threads cut off at both ends.
    if (name === 'player-feedback-many') await list(page).evaluate((e) => e.scrollTo(0, 300));
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId('player')).toHaveScreenshot(`${name}.png`);
  });
}

test('screenshot: feedback closed, with its button in the bar', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubFeedback(page, [{ slide: 1, threads: feedbackStates }]);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await expect(page.getByTestId('player-feedback-count')).toHaveText('2');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('player')).toHaveScreenshot('player-feedback-closed.png');
});

test('screenshot: a live deck has no feedback', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubFeedback(page, [{ slide: 1, threads: feedbackStates }]);
  const player = await mountPlayer(mount, page, inRoom(false));
  await open(page);
  await player.update(inRoom(true));
  await expect(button(page)).toHaveCount(0);
  // Off the bar, so no button is drawn as hovered.
  await page.mouse.move(640, 300);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('player')).toHaveScreenshot('player-feedback-live.png');
});
