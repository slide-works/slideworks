import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { ActivitySlot } from '../../guest/ActivitySlot';
import type { AudienceStatus } from '../../guest/useAudience';
import { POLL_CARD_TEST_IDS, pollOptionTestId } from '../../polls/testIds';
import type { GuestPollView, PollActivity } from '../../polls/types';
import { RANKING_INPUT_TEST_IDS } from '../../questions/guest/ranking/testIds';
import { QUESTION_CARD_TEST_IDS } from '../../questions/guest/testIds';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { pollActivity } from '../../test-support/fixtures/pollStates';
import { questionActivity } from '../../test-support/fixtures/questionStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { GUEST_CLOCK_TEST_IDS as CLOCK } from '../testIds';
import type { RoundClock, SentClock } from '../types';

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const NOW = 1_798_300_000_000;
const sent = (leftMs: number, limitMs = 60_000): SentClock => ({
  closesAt: NOW + leftMs,
  limitMs,
  now: NOW,
});
// What a route or the hub sends: the page stamps receivedAt over this one as it arrives.
const unstamped = (leftMs: number, limitMs?: number): RoundClock => ({
  ...sent(leftMs, limitMs),
  receivedAt: 0,
});
// A clock handed straight to the card counts from the page's own start, so its round is long or already over.
const held = (leftMs: number): RoundClock => ({ ...sent(leftMs, 600_000), receivedAt: 0 });

const open = pollActivity('open', { pick: 'one', max: null, results: 'afterClose' });
const ranking = questionActivity('ranking');

const viewOf = (activity: PollActivity, more: Partial<GuestPollView> = {}): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
  ...more,
});

const id = (page: Page, testId: string) => page.getByTestId(testId);
const option = (page: Page, position: number) => id(page, pollOptionTestId(position));
const fonts = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => undefined));

// The guest page with the poll on screen. push sends a new audience state with that clock, as the server does.
async function guestPage(page: Page, mount: Mount, activity: PollActivity = open, lang?: string) {
  const view = guestView('live');
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '**/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: viewOf(activity), hub });
  await mount(<AppRoutes />, {
    hooksConfig: { route: lang ? `/${lang}/j/482913` : '/j/482913', lang },
  });
  await expect(id(page, activity.ask ? QUESTION_CARD_TEST_IDS.card : POLL_CARD_TEST_IDS.card)) //
    .toBeVisible();
  await fonts(page);
  let seq = state.seq;
  const push = (clock: SentClock) =>
    hub.pushAudienceEvent(
      audienceState({
        ...state,
        seq: ++seq,
        activity: { ...activity, clock: { ...clock, receivedAt: 0 } },
      }),
    );
  return { hub, api, push };
}

// The card with the activity and the connection's status in the test's hands.
const slot = (activity: PollActivity, status: AudienceStatus = 'live') => (
  <AudienceHarness code="482913" view={guestView('live')}>
    <div style={{ display: 'flex', flexDirection: 'column', height: 600 }}>
      <ActivitySlot
        code="482913"
        activity={activity}
        status={status}
        presenter="Sam Rivera"
        slide={3}
      />
    </div>
  </AudienceHarness>
);

async function card(page: Page, mount: Mount, view: GuestPollView) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view, hub });
  const component = await mount(slot(view.activity!));
  await expect(option(page, 0)).toBeEnabled();
  await fonts(page);
  return { api, component };
}

const barShare = (page: Page) =>
  id(page, CLOCK.bar).evaluate(
    (bar) => bar.firstElementChild!.getBoundingClientRect().width / bar.clientWidth,
  );

// Holds the page's time still, so a count can be read exactly.
async function stopTime(page: Page) {
  await page.clock.pauseAt(10_000);
}

test('counts down and empties the bar', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount);
  await stopTime(page);

  // Under 30 s of page time in all: after that the paused stub's hub connection times out and joins again.
  await push(sent(12_000, 20_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('12 s');
  await expect.poll(() => barShare(page)).toBeCloseTo(0.6, 1);

  await page.clock.runFor(6_000);
  await expect(id(page, CLOCK.seconds)).toHaveText('6 s');
  await expect.poll(() => barShare(page)).toBeCloseTo(0.3, 1);

  // At zero the card only says so: the server's closed state is what locks it.
  await page.clock.runFor(7_000);
  await expect(id(page, CLOCK.seconds)).toHaveText('0 s');
  await expect(option(page, 0)).toBeEnabled();

  // Time added to a nearly empty bar fills it again.
  await push(sent(10_000, 30_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('10 s');
  await expect.poll(() => barShare(page)).toBeCloseTo(1 / 3, 1);
});

test('shows nothing new without a limit', async ({ mount, page }) => {
  await guestPage(page, mount);

  await expect(option(page, 0)).toBeEnabled();
  for (const testId of Object.values(CLOCK)) await expect(id(page, testId)).toHaveCount(0);
});

test('announces ten seconds left once', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount);
  await stopTime(page);
  await push(sent(12_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('12 s');
  await expect(id(page, CLOCK.announce)).toHaveText('');
  // Every change of the live region from here on.
  await id(page, CLOCK.announce).evaluate((region) => {
    const said: string[] = [];
    Object.assign(window, { said });
    new MutationObserver(() => said.push(region.textContent ?? '')).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  await page.clock.runFor(3_000);
  await expect(id(page, CLOCK.seconds)).toHaveText('9 s');
  await push(sent(14_000, 70_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('14 s');
  await page.clock.runFor(6_000);
  await expect(id(page, CLOCK.seconds)).toHaveText('8 s');

  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
    '10 seconds left',
  ]);
});

test('says nothing about ten seconds on a card that starts below', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount);
  await stopTime(page);

  await push(sent(5_000, 5_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('5 s');
  await page.clock.runFor(2_000);

  await expect(id(page, CLOCK.seconds)).toHaveText('3 s');
  await expect(id(page, CLOCK.announce)).toHaveText('');
});

test('says an answer came too late', async ({ mount, page }) => {
  const activity = { ...open, clock: held(400) };
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(400) }));
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(activity) } });

  await option(page, 1).click();

  await expect(id(page, CLOCK.late)).toHaveText(
    'Your answer arrived after time ran out, so it doesn’t count.',
  );
  await expect(id(page, POLL_CARD_TEST_IDS.conflict)).toHaveCount(0);
  await expect(option(page, 1)).not.toBeChecked();
  await expect(option(page, 1)).toBeDisabled();
  expect(api.answers).toHaveLength(1);

  // It stays through the close, in place of "You didn't send an answer".
  await component.update(slot({ ...open, phase: 'closed' }));
  await expect(id(page, POLL_CARD_TEST_IDS.closed)).toBeVisible();
  await expect(id(page, CLOCK.late)).toBeVisible();
  await expect(id(page, POLL_CARD_TEST_IDS.noAnswer)).toHaveCount(0);
});

test('keeps the conflict screen for a 409 that is not late', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf({ ...open, clock: unstamped(40_000) }));
  api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(open) } });

  await option(page, 1).click();

  await expect(id(page, POLL_CARD_TEST_IDS.conflict)).toBeVisible();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
});

test('sends a waiting answer when the phone is back in time', async ({ mount, page }) => {
  const activity = { ...open, clock: held(600_000) };
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(40_000) }));
  await component.update(slot(activity, 'reconnecting'));

  await option(page, 1).click();

  await expect(id(page, CLOCK.offline)).toHaveText(
    'You’re offline. Your answer counts only if it arrives before time runs out.',
  );
  expect(api.answers).toEqual([]);
  await component.update(slot(activity, 'live'));
  await expect(id(page, POLL_CARD_TEST_IDS.sent)).toBeVisible();
  expect(api.answers).toEqual([{ round: open.round, picks: [1], revision: 0 }]);
});

// An answer that waited offline: what the phone's own clock says decides nothing, the server does (C3).
test('sends a waiting answer even when its own count is at zero', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(40_000) }));
  await component.update(slot({ ...open, clock: held(0) }, 'reconnecting'));
  await option(page, 1).click();
  api.setView(viewOf({ ...open, clock: unstamped(0) }));

  await component.update(slot({ ...open, clock: held(0) }, 'live'));

  await expect(id(page, POLL_CARD_TEST_IDS.sent)).toBeVisible();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
  expect(api.answers).toHaveLength(1);
});

// Offline with a pick on option 1, and back after the round has closed. The server answers the send with reply.
async function backAfterClose(
  page: Page,
  mount: Mount,
  { clock, late, mine }: { clock: boolean; late?: true; mine?: GuestPollView['mine'] },
) {
  const activity = clock ? { ...open, clock: held(600_000) } : open;
  const { api, component } = await card(page, mount, viewOf(activity));
  await component.update(slot(activity, 'reconnecting'));
  await option(page, 1).click();
  const closed = viewOf({ ...open, phase: 'closed' }, { mine: mine ?? null });
  api.setView(closed);
  api.queueAnswer({ status: 409, json: { error: 'stale', late, current: closed } });
  await component.update(slot(closed.activity!, 'live'));
  await expect(id(page, POLL_CARD_TEST_IDS.closed)).toBeVisible();
  return { api };
}

test('says late when the server says a waiting answer was late', async ({ mount, page }) => {
  const { api } = await backAfterClose(page, mount, { clock: true, late: true });

  await expect(id(page, CLOCK.late)).toBeVisible();
  await expect(option(page, 1)).not.toBeChecked();
  expect(api.answers).toHaveLength(1);
});

test('says the round closed first when the server does not say late', async ({ mount, page }) => {
  const { api } = await backAfterClose(page, mount, { clock: true });

  await expect(id(page, POLL_CARD_TEST_IDS.failed)).toBeVisible();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await expect(id(page, POLL_CARD_TEST_IDS.conflict)).toHaveCount(0);
  expect(api.answers).toHaveLength(1);
});

test('sends nothing after a close on a round without a clock', async ({ mount, page }) => {
  const { api } = await backAfterClose(page, mount, { clock: false });

  await expect(id(page, POLL_CARD_TEST_IDS.failed)).toBeVisible();
  expect(api.answers).toEqual([]);
});

test('shows a waiting answer the server already holds as sent', async ({ mount, page }) => {
  const mine = { picks: [1], revision: 1 };
  const { api } = await backAfterClose(page, mount, { clock: true, late: true, mine });

  await expect(option(page, 1)).toBeChecked();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await expect(id(page, POLL_CARD_TEST_IDS.failed)).toHaveCount(0);
  expect(api.answers).toEqual([]);
});

test('shows an answer sent again as sent when the server already holds it', async ({
  mount,
  page,
}) => {
  const activity = { ...open, clock: unstamped(400) };
  const { api } = await card(page, mount, viewOf(activity));
  const holds = viewOf(activity, { mine: { picks: [1], revision: 1 } });
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: holds } });

  await option(page, 1).click();

  await expect(id(page, POLL_CARD_TEST_IDS.sent)).toBeVisible();
  await expect(option(page, 1)).toBeChecked();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
  expect(api.answers).toHaveLength(1);
});

test('lets a poll that opens again be answered after a late one', async ({ mount, page }) => {
  const activity = { ...open, clock: held(400) };
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(400) }));
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(activity) } });
  await option(page, 1).click();
  await expect(id(page, CLOCK.late)).toBeVisible();

  // The same round, open again with the full limit; this phone never saw it closed.
  await component.update(slot({ ...open, clock: held(600_000) }));

  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await option(page, 1).click();
  await expect(id(page, POLL_CARD_TEST_IDS.sent)).toBeVisible();
  expect(api.answers).toHaveLength(2);
});

// A tap still on its way when the presenter closes the poll.
async function closedWhileSending(page: Page, mount: Mount, activity: PollActivity) {
  const { api, component } = await card(page, mount, viewOf(activity));
  api.queueAnswer({ hold: true });
  await option(page, 1).click();
  await expect.poll(() => api.answers.length).toBe(1);
  await component.update(slot({ ...open, phase: 'closed' }));
  await expect(id(page, POLL_CARD_TEST_IDS.closed)).toBeVisible();
}

test('does not say no answer was sent while one is out on a timed poll', async ({
  mount,
  page,
}) => {
  await closedWhileSending(page, mount, { ...open, clock: held(600_000) });

  await expect(id(page, POLL_CARD_TEST_IDS.noAnswer)).toHaveCount(0);
});

test('keeps today’s words while an answer is out on a poll without a limit', async ({
  mount,
  page,
}) => {
  await closedWhileSending(page, mount, open);

  await expect(id(page, POLL_CARD_TEST_IDS.noAnswer)).toHaveText(
    'You didn’t send an answer for this one.',
  );
});

test('drops the late line when a poll opens again without its limit', async ({ mount, page }) => {
  const activity = { ...open, clock: held(400) };
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(400) }));
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(activity) } });
  await option(page, 1).click();
  await expect(id(page, CLOCK.late)).toBeVisible();

  await component.update(slot(open));

  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await expect(option(page, 1)).toBeEnabled();
});

test('sends nothing after the close of a poll that lost its limit', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf({ ...open, clock: unstamped(40_000) }));
  await component.update(slot(open));
  await component.update(slot(open, 'reconnecting'));
  await option(page, 1).click();
  const closed = viewOf({ ...open, phase: 'closed' });
  api.setView(closed);

  await component.update(slot(closed.activity!, 'live'));

  await expect(id(page, POLL_CARD_TEST_IDS.failed)).toBeVisible();
  expect(api.answers).toEqual([]);
});

test('says nothing about ten seconds after a jump past it', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount);
  await stopTime(page);
  await push(sent(25_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('25 s');

  await push(sent(3_000));

  await expect(id(page, CLOCK.seconds)).toHaveText('3 s');
  await expect(id(page, CLOCK.announce)).toHaveText('');
});

const order = async (page: Page) => {
  const items = id(page, RANKING_INPUT_TEST_IDS.item);
  await expect(items).toHaveCount(ranking.options.length);
  for (let i = 0; i < ranking.options.length; i++) await items.nth(i).click();
  await id(page, QUESTION_CARD_TEST_IDS.send).click();
};

test('counts down on a question, and says its answer came too late', async ({ mount, page }) => {
  const { api } = await guestPage(page, mount, { ...ranking, clock: unstamped(40_000) });
  await expect(id(page, CLOCK.seconds)).toBeVisible();
  api.queueAnswer({
    status: 409,
    json: { error: 'stale', late: true, current: viewOf(ranking) },
  });

  await order(page);

  await expect(id(page, CLOCK.late)).toBeVisible();
  await expect(id(page, QUESTION_CARD_TEST_IDS.conflict)).toHaveCount(0);
  await expect(id(page, QUESTION_CARD_TEST_IDS.send)).toHaveCount(0);
});

test('lets a question that opens again be answered after a late one', async ({ mount, page }) => {
  const activity = { ...ranking, clock: unstamped(40_000) };
  const { api, push } = await guestPage(page, mount, activity);
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(activity) } });
  await order(page);
  await expect(id(page, CLOCK.late)).toBeVisible();

  await push(sent(90_000, 90_000));

  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await id(page, QUESTION_CARD_TEST_IDS.send).click();
  await expect(id(page, QUESTION_CARD_TEST_IDS.sent)).toBeVisible();
});

// The question's card with a ranking sent while offline, and back after its round has closed.
async function questionBackAfterClose(
  page: Page,
  mount: Mount,
  { clock, late }: { clock: boolean; late?: true },
) {
  const activity = clock ? { ...ranking, clock: held(600_000) } : ranking;
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(activity), hub });
  const component = await mount(slot(activity));
  await expect(id(page, RANKING_INPUT_TEST_IDS.item).first()).toBeEnabled();
  await component.update(slot(activity, 'reconnecting'));
  await order(page);
  await expect(id(page, QUESTION_CARD_TEST_IDS.queued)).toBeVisible();
  const closed = viewOf({ ...ranking, phase: 'closed' });
  api.setView(closed);
  api.queueAnswer({ status: 409, json: { error: 'stale', late, current: closed } });
  await component.update(slot(closed.activity!, 'live'));
  await expect(id(page, QUESTION_CARD_TEST_IDS.closed)).toBeVisible();
  return { api };
}

// The question's card over a ranking with a long clock.
async function timedRanking(page: Page, mount: Mount) {
  const activity = { ...ranking, clock: held(600_000) };
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(activity), hub });
  const component = await mount(slot(activity));
  await expect(id(page, RANKING_INPUT_TEST_IDS.item).first()).toBeEnabled();
  return { activity, api, component };
}

test('drops the late line when a question opens again without its limit', async ({
  mount,
  page,
}) => {
  const { activity, api, component } = await timedRanking(page, mount);
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(activity) } });
  await order(page);
  await expect(id(page, CLOCK.late)).toBeVisible();

  await component.update(slot(ranking));

  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await expect(id(page, QUESTION_CARD_TEST_IDS.send)).toBeEnabled();
});

test('sends no ranking after the close of a question that lost its limit', async ({
  mount,
  page,
}) => {
  const { api, component } = await timedRanking(page, mount);
  await component.update(slot(ranking));
  await component.update(slot(ranking, 'reconnecting'));
  await order(page);
  await expect(id(page, QUESTION_CARD_TEST_IDS.queued)).toBeVisible();
  const closed = viewOf({ ...ranking, phase: 'closed' });
  api.setView(closed);

  await component.update(slot(closed.activity!, 'live'));

  await expect(id(page, QUESTION_CARD_TEST_IDS.failed)).toBeVisible();
  expect(api.questionAnswers).toEqual([]);
});

test('says late when the server says a waiting ranking was late', async ({ mount, page }) => {
  const { api } = await questionBackAfterClose(page, mount, { clock: true, late: true });

  await expect(id(page, CLOCK.late)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(1);
});

test('says a ranking’s round closed first without late', async ({ mount, page }) => {
  const { api } = await questionBackAfterClose(page, mount, { clock: true });

  await expect(id(page, QUESTION_CARD_TEST_IDS.failed)).toBeVisible();
  await expect(id(page, CLOCK.late)).toHaveCount(0);
  await expect(id(page, QUESTION_CARD_TEST_IDS.conflict)).toHaveCount(0);
  expect(api.questionAnswers).toHaveLength(1);
});

test('sends no ranking after a close without a clock', async ({ mount, page }) => {
  const { api } = await questionBackAfterClose(page, mount, { clock: false });

  await expect(id(page, QUESTION_CARD_TEST_IDS.failed)).toBeVisible();
  expect(api.questionAnswers).toEqual([]);
});

const box = async (page: Page, testId: string) => (await id(page, testId).boundingBox())!;

test('stands the seconds at the right of the kind label’s row, with the bar across below', async ({
  mount,
  page,
}) => {
  await guestPage(page, mount, { ...open, clock: unstamped(600_000) });

  const kind = await box(page, POLL_CARD_TEST_IDS.kind);
  const seconds = await box(page, CLOCK.seconds);
  const bar = await box(page, CLOCK.bar);
  const question = await box(page, POLL_CARD_TEST_IDS.question);
  expect(seconds.y).toBeLessThan(kind.y + kind.height);
  expect(bar.y).toBeGreaterThanOrEqual(kind.y + kind.height);
  expect(bar.y + bar.height).toBeLessThanOrEqual(question.y);
  expect(seconds.x + seconds.width).toBeCloseTo(bar.x + bar.width, 0);
  expect(bar.width).toBeCloseTo(question.width, 0);
});

for (const lang of ['de', 'th', 'fr']) {
  test(`wraps the kind row with a round number and 597 s at 320 px and 200 % in ${lang}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const activity = { ...open, number: 2, clock: unstamped(597_000, 600_000) };
    await guestPage(page, mount, activity, lang);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fonts(page);
    await expect(id(page, POLL_CARD_TEST_IDS.round)).toBeVisible();
    // Three digits: the count runs while the page is zoomed.
    await expect(id(page, CLOCK.seconds)).toContainText(/^59\d/);

    expect(await cramped(page, CLOCK.clock)).toEqual([]);
    const card = (await id(page, POLL_CARD_TEST_IDS.card).boundingBox())!;
    for (const testId of [POLL_CARD_TEST_IDS.round, CLOCK.seconds, CLOCK.bar]) {
      const part = await box(page, testId);
      expect(part.x + part.width, testId).toBeLessThanOrEqual(card.x + card.width);
    }
  });
}

// What doesn't fit in the card: anything of the clock's or its lines' that is wider than its box or sticks out of the card.
const cramped = (page: Page, testId: string) =>
  id(page, testId).evaluate((element) => {
    const card = element.closest('article')!.getBoundingClientRect();
    return [element, ...element.querySelectorAll<HTMLElement>('p')]
      .filter((part) => getComputedStyle(part).display !== 'contents')
      .filter((part) => !part.classList.contains('sr-only'))
      .filter(
        (part) =>
          part.scrollWidth > part.clientWidth + 1 ||
          part.getBoundingClientRect().right > card.right,
      )
      .map((part) => `${part.scrollWidth} in ${part.clientWidth}: ${part.textContent}`);
  });

for (const lang of ['de', 'th', 'fr']) {
  test(`fits the clock and the late line at 320 px and 200 % in ${lang}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const { api } = await guestPage(page, mount, { ...open, clock: unstamped(600_000) }, lang);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await fonts(page);
    await expect(id(page, CLOCK.seconds)).toBeVisible();
    expect(await cramped(page, CLOCK.clock)).toEqual([]);

    api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(open) } });
    await option(page, 1).click();
    await expect(id(page, CLOCK.late)).toBeVisible();
    expect(await cramped(page, CLOCK.late)).toEqual([]);
  });

  test(`fits the offline line at 320 px and 200 % in ${lang}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const view = viewOf({ ...open, clock: unstamped(600_000) });
    const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
    await stubPollApi(page, { view, hub });
    const activity = { ...open, clock: held(600_000) };
    const component = await mount(slot(activity), { hooksConfig: { lang } });
    await expect(option(page, 0)).toBeEnabled();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await component.update(slot(activity, 'reconnecting'));
    await option(page, 1).click();
    await expect(id(page, CLOCK.offline)).toBeVisible();
    await fonts(page);
    expect(await cramped(page, CLOCK.offline)).toEqual([]);
  });
}

test('screenshot: a poll with a clock', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount);
  await stopTime(page);
  await push(sent(42_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('42 s');

  await expect(page).toHaveScreenshot('card-clock-poll.png');
});

test('screenshot: a ranking with a clock', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { push } = await guestPage(page, mount, ranking);
  await stopTime(page);
  await push(sent(14_000));
  await expect(id(page, CLOCK.seconds)).toHaveText('14 s');

  await expect(page).toHaveScreenshot('card-clock-ranking.png');
});

test('screenshot: an answer that came too late', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf({ ...open, clock: unstamped(400) }));
  api.queueAnswer({ status: 409, json: { error: 'stale', late: true, current: viewOf(open) } });
  await option(page, 1).click();
  await expect(id(page, CLOCK.late)).toBeVisible();

  await expect(id(page, POLL_CARD_TEST_IDS.card)).toHaveScreenshot('card-clock-late.png');
});

test('screenshot: offline with a clock', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  const { component } = await card(page, mount, viewOf({ ...open, clock: unstamped(40_000) }));
  await stopTime(page);
  const activity = { ...open, clock: { ...sent(24_000), receivedAt: 10_000 } };
  await component.update(slot(activity, 'reconnecting'));
  await option(page, 1).click();
  await page.clock.runFor(100);
  await expect(id(page, CLOCK.offline)).toBeVisible();

  await expect(id(page, POLL_CARD_TEST_IDS.card)).toHaveScreenshot('card-clock-offline.png');
});
