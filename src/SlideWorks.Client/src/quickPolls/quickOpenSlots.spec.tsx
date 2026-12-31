import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPlaySlide } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { JoinProvider } from '../slides/JoinContext';
import { OpenResponseScreenLive } from '../openResponses/OpenResponseScreenLive';
import type { OpenResponseControlView } from '../openResponses/types';
import { OPEN_PRESENTER_IDS } from '../openResponses/presenter/testIds';
import { PollScreenLive } from '../slides/PollScreenLive';
import { SlideRenderer } from '../slides/SlideRenderer';
import type { SlideDeck } from '../slides/slots';
import { guestView } from '../test-support/fixtures/guestStates';
import { lookViewOf } from '../test-support/fixtures/lookViewOf';
import { presentationState } from '../test-support/fixtures/presenting';
import {
  quickOpenActivity,
  quickOpenControl,
  quickOpenEvent,
} from '../test-support/fixtures/quickOpenStates';
import { quickPollControl } from '../test-support/fixtures/quickPollStates';
import { deckPlayWithPoll } from '../test-support/fixtures/screens';
import { PLAIN_SLIDE, quickPollHarness } from '../test-support/QuickPollHarness';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { settle } from '../test-support/gate';
import { QuickCard } from './guest/QuickCard';
import { QUICK_CARD_TEST_IDS as CARD } from './guest/testIds';
import { QUICK_SCREEN_TEST_IDS as SCREEN } from './screen/testIds';
import { QUICK_POLL_TEST_IDS as IDS } from './testIds';

// SW-619's places for a quick word cloud and short text (C6, C8, C11). What the stubs draw is tested by their own specs.

test.use({ viewport: { width: 1920, height: 1080 } });

const deckView = deckPlayWithPoll();
const deckId = deckView.id;
const liveJoin = { ...deckView.join, live: true };
// Slide 1 has no question of its own.
const PLAIN = deckView.slides[0];
const deck: SlideDeck = {
  title: deckView.title,
  author: deckView.author,
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

// The sample's cloud, asked on the plain slide.
const cloud = (kind: 'open' | 'blank' = 'open') => quickOpenControl('cloud', kind);
const event = (sample: 'presenter' | 'gone') => ({
  ...quickOpenEvent('cloud', sample),
  slide: PLAIN.number,
});

// A deck that is live, whose plain slide answers `held` (404 once null).
async function stubScreen(page: Page, held: { view: OpenResponseControlView | null }) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/live', (route) =>
    route.fulfill({
      json: {
        sessionId: 'session-1',
        code: liveJoin.code,
        codeLabel: liveJoin.codeLabel,
        joinUrl: liveJoin.joinUrl,
        hostLabel: liveJoin.hostLabel,
        live: true,
        joinedCount: 41,
        joinBar: false,
        readingIn: null,
      },
    }),
  );
  await page.route('**/api/decks/*/polls/*', (route) =>
    route.fulfill({ status: 404, json: { error: 'No poll' } }),
  );
  const reads: number[] = [];
  await page.route('**/api/decks/*/slides/*/response', (route) => {
    reads.push(Number(new URL(route.request().url()).pathname.split('/')[5]));
    return held.view === null
      ? route.fulfill({ status: 404, json: { error: 'Not found' } })
      : route.fulfill({ json: held.view });
  });
  return { hub, reads };
}

function player(...slides: DeckPlaySlide[]) {
  return (
    <JoinProvider deckId={deckId} join={liveJoin} owner>
      <PollScreenLive deckId={deckId} owner>
        <OpenResponseScreenLive deckId={deckId} owner>
          {(slides.length === 0 ? [PLAIN] : slides).map((slide) => (
            <SlideRenderer key={slide.number} slide={slide} deck={deck} total={6} step={0} />
          ))}
        </OpenResponseScreenLive>
      </PollScreenLive>
    </JoinProvider>
  );
}

const onSlide = (number: number) => presentationState({ deckId, seq: 900, slide: number, step: 0 });

test("a big screen reloaded on a plain slide shows the quick word cloud's place", async ({
  mount,
  page,
}) => {
  const { hub, reads } = await stubScreen(page, { view: cloud() });
  await mount(player());
  await expect.poll(() => hub.watches.length).toBe(3);
  hub.pushState(onSlide(PLAIN.number));

  await expect(page.getByTestId(IDS.overlay).getByTestId(SCREEN.card)).toHaveAttribute(
    'data-kind',
    'wordCloud',
  );
  expect(reads).toEqual([PLAIN.number]);
});

test('a dismissed one goes away, and an older event does not bring it back', async ({
  mount,
  page,
}) => {
  const held: { view: OpenResponseControlView | null } = { view: cloud() };
  const { hub } = await stubScreen(page, held);
  await mount(player());
  await expect.poll(() => hub.watches.length).toBe(3);
  hub.pushState(onSlide(PLAIN.number));
  const card = page.getByTestId(SCREEN.card);
  await expect(card).toBeVisible();

  held.view = null;
  hub.pushAudienceEvent(event('gone'));
  await expect(card).toHaveCount(0);

  hub.pushAudienceEvent(event('presenter'));
  await settle(page, 300);
  await expect(card).toHaveCount(0);
});

test('another quick word cloud takes the place of a later round of the last one', async ({
  mount,
  page,
}) => {
  const first = { ...cloud(), number: 2 };
  const { hub } = await stubScreen(page, { view: first });
  await mount(player());
  await expect.poll(() => hub.watches.length).toBe(3);
  hub.pushState(onSlide(PLAIN.number));
  const card = page.getByTestId(SCREEN.card);
  await expect(card).toContainText(first.question!);

  const next = event('presenter');
  hub.pushAudienceEvent({
    ...next,
    question: 'A second question',
    quick: { ...next.quick!, id: '5b2d9e41-7c83-4a16-9f0b-3d6e8a1c4999' },
  });
  await expect(card).toContainText('A second question');
});

test("a slide's own word cloud is as before", async ({ mount, page }) => {
  const own = { ...cloud() };
  delete own.quick;
  delete own.question;
  const slide = {
    ...PLAIN,
    layout: 'word-cloud',
    steps: 0,
    slots: { question: 'One word for this talk?' },
  } as DeckPlaySlide;
  const { hub, reads } = await stubScreen(page, { view: own });
  await mount(player(slide));
  await expect.poll(() => hub.watches.length).toBe(3);
  hub.pushState(onSlide(slide.number));

  await expect(page.getByTestId('word-cloud-word-0')).toHaveText(own.entries[0].text);
  await settle(page, 300);
  await expect(page.getByTestId(IDS.overlay)).toHaveCount(0);
  expect(reads).toEqual([slide.number]);
});

test('the current one goes from a poll to a word cloud and back', async ({ mount, page }) => {
  const poll = quickPollControl('yesNo', 'open', { slide: PLAIN_SLIDE });
  const quick = await quickPollHarness(page, { screen: 'presenter', current: poll });
  let view: OpenResponseControlView | null = null;
  await page.route(new RegExp(`/slides/${PLAIN_SLIDE}/response$`), (route) =>
    view === null
      ? route.fulfill({ status: 404, json: { error: 'Not found' } })
      : route.fulfill({ json: view }),
  );
  await mount(<AppRoutes />, quick.route);
  await quick.ready();
  const now = page.getByTestId('presenter-now');
  await expect(page.getByTestId(IDS.panel)).toBeAttached();

  // Another screen dismisses the poll and starts a word cloud.
  quick.dismiss();
  await expect(page.getByTestId(IDS.panel)).toHaveCount(0);
  view = cloud();
  quick.hub.pushAudienceEvent({ ...event('presenter'), slide: PLAIN_SLIDE });
  await expect(now.getByTestId(SCREEN.card)).toHaveAttribute('data-kind', 'wordCloud');
  await expect(page.getByTestId(IDS.presenterAskReason)).toHaveText('A quick poll is showing');

  view = null;
  quick.hub.pushAudienceEvent({ ...event('gone'), slide: PLAIN_SLIDE });
  await expect(now.getByTestId(SCREEN.card)).toHaveCount(0);
  await expect(page.getByTestId(IDS.presenterAskReason)).toHaveCount(0);

  // A read that still answers it, as a late one would, does not bring it back.
  view = cloud();
  quick.hub.pushAudienceEvent({ ...event('presenter'), slide: PLAIN_SLIDE });
  await settle(page, 300);
  await expect(now.getByTestId(SCREEN.card)).toHaveCount(0);

  quick.push(
    quickPollControl('yesNo', 'open', {
      slide: PLAIN_SLIDE,
      quick: { ...poll.quick!, id: '3f6a1c2e-9b47-4d58-a1f0-7c2e5b90d099' },
    }),
  );
  await expect(page.getByTestId(IDS.panel)).toBeAttached();
});

test("a guest's quick word cloud and short text mount their card", async ({ mount }) => {
  for (const [preset, id] of [
    ['cloud', CARD.cloud],
    ['text', CARD.text],
  ] as const) {
    const card = await mount(
      <QuickCard
        code="482913"
        activity={quickOpenActivity(preset)}
        status="live"
        polls={{} as never}
        presenter="Sam Rivera"
        slide={1}
      />,
    );
    await expect(card.and(card.page().getByTestId(id))).toBeVisible();
    await card.unmount();
  }
});

test('after a 404 the big screen does not read again as the presenter moves', async ({
  mount,
  page,
}) => {
  const { hub, reads } = await stubScreen(page, { view: null });
  await mount(player());
  await expect.poll(() => hub.watches.length).toBe(3);
  hub.pushState(onSlide(1));
  await expect.poll(() => reads).toEqual([1]);

  for (const [at, slide] of [3, 4, 5].entries()) {
    hub.pushState(presentationState({ deckId, seq: 901 + at, slide, step: 0 }));
    await settle(page, 200);
  }
  expect(reads).toEqual([1]);
});

for (const screen of ['presenter', 'remote'] as const) {
  test(`a failed read of a quick word cloud draws no open response part on the ${screen}`, async ({
    mount,
    page,
  }) => {
    if (screen === 'remote') await page.setViewportSize({ width: 390, height: 844 });
    const quick = await quickPollHarness(page, { screen });
    let fails = false;
    let failed = 0;
    await page.route(new RegExp(`/slides/${PLAIN_SLIDE}/response$`), (route) => {
      if (!fails) return route.fulfill({ json: cloud() });
      failed += 1;
      return route.fulfill({ status: 500, json: {} });
    });
    await mount(<AppRoutes />, quick.route);
    await quick.ready();
    const card = page.getByTestId(SCREEN.card);
    await expect(card).toBeVisible();

    fails = true;
    quick.hub.pushAudienceEvent({ ...event('presenter'), slide: PLAIN_SLIDE });
    await expect.poll(() => failed).toBeGreaterThan(0);
    await settle(page, 300);
    await expect(card).toBeVisible();
    await expect(
      page.getByTestId(
        screen === 'presenter' ? OPEN_PRESENTER_IDS.panel : OPEN_PRESENTER_IDS.strip,
      ),
    ).toHaveCount(0);
  });
}
