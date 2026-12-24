import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { ActivitySlot } from '../../guest/ActivitySlot';
import { GuestLanguageContext } from '../../guest/language/GuestLanguageContext';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import type { AudienceStatus } from '../../guest/useAudience';
import type { GuestPollView, PollActivity } from '../../polls/types';
import { AudienceHarness } from '../../test-support/AudienceHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import {
  questionActivity,
  questionGuestView,
  questionTally,
} from '../../test-support/fixtures/questionStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { QUESTION_CARD_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('scales');
const closed: PollActivity = { ...open, phase: 'closed' };
const NOBODY = questionTally('scales', { answered: 0, room: null });

const viewOf = (activity: PollActivity, more: Partial<GuestPollView> = {}): GuestPollView => ({
  activity,
  mine: null,
  tally: null,
  joinedLate: false,
  ...more,
});
const answered = (activity: PollActivity = open): GuestPollView => ({
  ...questionGuestView('scales'),
  activity,
});

const id = (page: Page, testId: string) => page.getByTestId(testId);
const stub = (page: Page) => page.getByTestId('question-stub');
const fill = (page: Page, how: 'part' | 'full') => page.getByTestId(`question-stub-${how}`).click();

type Shown = { activity?: PollActivity; status?: AudienceStatus; slide?: number; lang?: string };

const slot = ({ activity = open, status = 'live', slide = 3, lang }: Shown = {}) => (
  <AudienceHarness code="482913" view={guestView('live')}>
    <GuestLanguageContext value={lang ?? null}>
      <div style={{ display: 'flex', flexDirection: 'column', height: 600 }}>
        <ActivitySlot
          code="482913"
          activity={activity}
          status={status}
          presenter="Sam Rivera"
          slide={slide}
        />
      </div>
    </GuestLanguageContext>
  </AudienceHarness>
);

// The card over the stub routes and hub, with the activity and status in the test's hands.
async function card(page: Page, mount: Mount, view: GuestPollView, shown: Shown = {}) {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view, hub });
  const component = await mount(slot({ activity: view.activity!, ...shown }));
  return { hub, api, component };
}

// Each row of C8's table.

test('is locked with no Send while the guest’s own answer loads', async ({ mount, page }) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open) });
  api.queueGet({ hold: true });

  await mount(slot());

  await expect(id(page, 'question-stub-full')).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
  await api.release();
  await expect(id(page, 'question-stub-full')).toBeEnabled();
});

test('shows why the server won’t give the answer, and never that it wasn’t sent', async ({
  mount,
  page,
}) => {
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open) });
  api.queueGet({ status: 400, json: { error: 'no_guest' } });

  await mount(slot());

  await expect(id(page, IDS.refused)).toHaveText(
    'Your browser isn’t keeping this site’s cookie. Allow cookies for this site, then reload the page.',
  );
  await expect(id(page, IDS.foot)).not.toContainText('wasn’t sent');
  await expect(id(page, IDS.send)).toHaveCount(0);
});

test('says a draft round isn’t open yet, with the input locked', async ({ mount, page }) => {
  const draft: PollActivity = { ...open, round: null, phase: 'draft' };
  await card(page, mount, viewOf(draft));

  await expect(id(page, IDS.notOpen)).toHaveText(
    'Sam Rivera hasn’t opened this question yet. It opens by itself, so keep this page open.',
  );
  await expect(id(page, 'question-stub-full')).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
});

test('shows progress while choosing, and sends only a ready draft', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));

  await expect(id(page, IDS.kind)).toHaveText('Scales · 1 to 5');
  await expect(id(page, IDS.question)).toHaveText(open.question);
  await expect(id(page, IDS.privacy)).toHaveText('Private: Sam Rivera sees totals only');
  await expect(id(page, IDS.progress)).toHaveText('0 of 4 rated');
  await expect(id(page, IDS.foot)).toContainText('You can change it later');
  await expect(id(page, IDS.send)).toBeDisabled();

  await fill(page, 'part');
  await expect(id(page, IDS.progress)).toHaveText('1 of 4 rated');
  await expect(id(page, IDS.send)).toBeDisabled();

  await fill(page, 'full');
  await expect(id(page, IDS.send)).toHaveAccessibleName(`Send answer: ${open.question}`);
  await id(page, IDS.send).click();

  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [5, 5, 5, 5], revision: 0 }]);
});

test('is locked and says so while sending', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  api.queueAnswer({ hold: true });
  await fill(page, 'full');

  await id(page, IDS.send).click();

  await expect(id(page, IDS.sending)).toHaveText('Sending your answer…');
  await expect(id(page, 'question-stub-full')).toBeDisabled();
  await expect(id(page, IDS.send)).toHaveCount(0);
  await expect(id(page, IDS.foot)).toBeFocused();
});

test('keeps an answer sent offline, and sends it once back', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await fill(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));

  await id(page, IDS.send).click();

  await expect(id(page, IDS.queued)).toHaveText(
    'You’re offline. Your answer is saved on this phone and goes when you’re back.',
  );
  await expect(id(page, 'question-stub-full')).toBeDisabled();
  expect(api.questionAnswers).toEqual([]);
  await component.update(slot({ status: 'live' }));
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(1);
});

test('takes a waiting answer back with Change my answer', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await fill(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));
  await id(page, IDS.send).click();

  await id(page, IDS.change).click();

  await expect(id(page, 'question-stub-full')).toBeEnabled();
  await expect(stub(page)).toHaveAttribute('data-draft', '[5,5,5,5]');
  await expect(id(page, IDS.send)).toBeEnabled();
  expect(api.questionAnswers).toEqual([]);
});

test('asks again after a 409, with Send it and Clear', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await fill(page, 'full');
  api.queueAnswer({ status: 409, json: { error: 'stale', current: viewOf(open) } });

  await id(page, IDS.send).click();

  await expect(id(page, IDS.conflict)).toHaveText(
    'Sam Rivera changed the question. Send this answer again?',
  );
  await expect(id(page, IDS.sendIt)).toHaveAccessibleName(`Send it: ${open.question}`);
  await id(page, IDS.clear).click();
  await expect(id(page, IDS.progress)).toHaveText('0 of 4 rated');
});

test('says a failed answer wasn’t sent, why, and sends it again', async ({ mount, page }) => {
  const { api } = await card(page, mount, viewOf(open));
  await fill(page, 'full');
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });

  await id(page, IDS.send).click();

  await expect(page.getByRole('alert')).toContainText('Your answer wasn’t sent.');
  await expect(id(page, IDS.failed)).toHaveText(
    'You’ve changed your answer a lot in the last minute. Wait a moment, then send it again.',
  );
  await id(page, IDS.sendAgain).click();
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(api.questionAnswers).toHaveLength(2);
});

test('shows a sent answer with the count, the room’s numbers and Change my answer', async ({
  mount,
  page,
}) => {
  await card(page, mount, answered());

  await expect(id(page, IDS.sent)).toContainText('Answer sent');
  await expect(id(page, IDS.announce)).toHaveText('Answer sent');
  await expect(id(page, IDS.answered)).toHaveText('38 answers so far');
  await expect(stub(page)).toContainText('Room 3.8');
  await expect(stub(page)).toHaveAttribute('data-draft', '[4,3,5,3]');
  await expect(id(page, IDS.resultsLater)).toHaveCount(0);

  await id(page, IDS.change).click();

  await expect(id(page, 'question-stub-full')).toBeEnabled();
  await expect(id(page, IDS.announce)).toHaveText('You can change your answer now.');
  await expect(stub(page)).not.toContainText('Room 3.8');
});

test('says when results wait for the close', async ({ mount, page }) => {
  const later: PollActivity = { ...open, results: 'afterClose', roomSeesCounts: false };
  await card(page, mount, answered(later));

  await expect(id(page, IDS.resultsLater)).toHaveText(
    'Results show on the big screen when Sam Rivera closes the question.',
  );
});

test('locks a sent answer when the question closes', async ({ mount, page }) => {
  await card(page, mount, answered(closed));

  await expect(id(page, IDS.closed)).toContainText('Question closed');
  await expect(id(page, IDS.closed)).toContainText('38 answers');
  await expect(id(page, 'question-stub-full')).toBeDisabled();
  await expect(id(page, IDS.change)).toHaveCount(0);
});

for (const [how, reason] of [
  ['part', 'You hadn’t finished, so nothing was sent.'],
  ['full', 'You didn’t tap Send, so nothing was sent.'],
] as const) {
  test(`says nothing was sent when it closes on a ${how} draft`, async ({ mount, page }) => {
    const { api, component } = await card(page, mount, viewOf(open));
    await fill(page, how);
    api.setView(viewOf(closed, { tally: NOBODY }));

    await component.update(slot({ activity: closed }));

    await expect(id(page, IDS.notSent)).toHaveText(reason);
    await expect(id(page, IDS.closed)).toContainText('Question closed');
    expect(api.questionAnswers).toEqual([]);
  });
}

test('says the points weren’t all used when it closes on part of them', async ({ mount, page }) => {
  const points = questionActivity('points');
  const { api, component } = await card(page, mount, viewOf(points));
  await fill(page, 'part');
  api.setView(viewOf({ ...points, phase: 'closed' }));

  await component.update(slot({ activity: { ...points, phase: 'closed' } }));

  await expect(id(page, IDS.notSent)).toHaveText(
    'You hadn’t used all your points, so nothing was sent.',
  );
});

test('says an untouched question got no answer', async ({ mount, page }) => {
  await card(page, mount, viewOf(closed));

  await expect(id(page, IDS.noAnswer)).toHaveText('You didn’t send an answer for this one.');
});

test('says the guest joined after it closed', async ({ mount, page }) => {
  await card(page, mount, viewOf(closed, { joinedLate: true }));

  await expect(id(page, IDS.joinedLate)).toHaveText('You joined after this question closed.');
});

// The awkward cases.

test('starts the draft again in a new round', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await fill(page, 'part');
  const next: PollActivity = { ...open, round: 'round-two', number: 2 };
  api.setView(viewOf(next));

  await component.update(slot({ activity: next }));

  await expect(id(page, IDS.round)).toHaveText('Round 2');
  await expect(stub(page)).toHaveAttribute('data-draft', '[null,null,null,null]');
});

test('draws a next slide of another type from its own activity', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, answered());
  await expect(id(page, IDS.sent)).toBeVisible();
  const points = questionActivity('points');
  api.setView(viewOf(points));

  await component.update(slot({ activity: points, slide: 4 }));

  await expect(id(page, IDS.kind)).toHaveText('100 points');
  await expect(id(page, IDS.progress)).toHaveText('Use all 100 to send');
  await expect(stub(page)).toHaveAttribute('data-draft', '[0,0,0,0]');
  await expect(id(page, IDS.sent)).toHaveCount(0);
});

test('says the answer wasn’t sent when the close beats it', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  api.queueAnswer({ hold: true });
  await fill(page, 'full');
  await id(page, IDS.send).click();
  await expect(id(page, IDS.sending)).toBeVisible();

  api.setView(viewOf(closed));
  await component.update(slot({ activity: closed }));
  await api.release();

  await expect(id(page, IDS.failed)).toHaveText(
    'The question closed before your answer could be sent.',
  );
  await expect(id(page, IDS.closed)).toContainText('Question closed');
  await expect(id(page, IDS.sendAgain)).toHaveCount(0);
});

test('shows no result to a guest who hasn’t answered, though a tally is in before the read', async ({
  mount,
  page,
}) => {
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  const api = await stubPollApi(page, { view: viewOf(open), hub });
  api.queueGet({ hold: true });
  await mount(slot());
  await expect.poll(() => api.gets).toBe(1);
  await expect.poll(() => hub.audienceJoins.length).toBe(1);

  hub.pushPollTally(questionTally('scales'));
  await api.release();

  await expect(id(page, IDS.send)).toBeVisible();
  await expect(stub(page)).not.toContainText('Room');
});

test('keeps the draft when the language changes', async ({ mount, page }) => {
  const { api, component } = await card(page, mount, viewOf(open));
  await fill(page, 'part');
  const thai: PollActivity = {
    ...open,
    question: 'ข้อใดจริงกับทีมของเรา',
    options: ['หนึ่ง', 'สอง', 'สาม', 'สี่'],
  };
  api.setView(viewOf(thai));

  await component.update(slot({ activity: thai, lang: 'th' }));

  await expect(id(page, IDS.question)).toHaveText(thai.question);
  await expect(stub(page)).toContainText('สอง');
  await expect(stub(page)).toHaveAttribute('data-draft', '[5,null,null,null]');
});

// The card in the guest page.

// The guest page with a question on slide 2.
async function guestPage(
  page: Page,
  activity: PollActivity,
  poll: GuestPollView,
  { joins = true } = {},
) {
  const view = guestView('live');
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const api = await stubPollApi(page, { view: poll, hub: joins ? hub : undefined });
  return { hub, api };
}

const route = { hooksConfig: { route: '/j/482913' } };
const scroller = (page: Page) => id(page, IDS.scroll);
const scrollTop = (page: Page) => scroller(page).evaluate((el) => el.scrollTop);
const toBottom = (page: Page) => scroller(page).evaluate((el) => (el.scrollTop = el.scrollHeight));
// To the foot, scrolling the page as well where the slide leaves next to nothing for the card.
async function reach(page: Page) {
  await toBottom(page);
  await id(page, IDS.send).scrollIntoViewIfNeeded();
}
const noSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('scrolls the whole card and leaves the slide where it is', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 746 });
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.send)).toBeVisible();
  const slide = await id(page, GUEST_TEST_IDS.slide).boundingBox();
  const heading = (await id(page, IDS.question).boundingBox())!;
  expect(await scrollTop(page)).toBe(0);
  await expect(id(page, IDS.send)).not.toBeInViewport();

  await toBottom(page);

  await expect(id(page, IDS.send)).toBeInViewport();
  expect((await id(page, IDS.question).boundingBox())!.y).toBeLessThan(heading.y);
  expect(await id(page, GUEST_TEST_IDS.slide).boundingBox()).toEqual(slide);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(0);
});

test('keeps scroll and focus when results arrive', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 746 });
  const hidden = { ...answered(), tally: questionTally('scales', { room: null }) };
  const { hub } = await guestPage(page, open, hidden as GuestPollView);
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  await toBottom(page);
  await id(page, IDS.change).focus();
  const before = await scrollTop(page);
  expect(before).toBeGreaterThan(0);

  hub.pushPollTally(questionTally('scales', { answered: 39 }));

  await expect(stub(page)).toContainText('Room 3.8');
  await expect(id(page, IDS.answered)).toHaveText('39 answers so far');
  expect(await scrollTop(page)).toBe(before);
  await expect(id(page, IDS.change)).toBeFocused();
});

test('keeps its place through a reconnect after Send', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 746 });
  const { hub, api } = await guestPage(page, open, answered());
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  await toBottom(page);
  const before = await scrollTop(page);
  api.queueGet({ hold: true });

  hub.drop();

  await expect.poll(() => api.gets).toBe(2);
  await expect(id(page, IDS.sent)).toHaveCount(0);
  await expect(stub(page)).toContainText('Room 3.8');
  expect(await scrollTop(page)).toBe(before);
  await api.release();
  await expect(id(page, IDS.sent)).toBeVisible();
  expect(await scrollTop(page)).toBe(before);
  expect(api.questionAnswers).toEqual([]);
});

const wide: PollActivity = {
  ...open,
  question: 'Wie sehr trifft das auf unsere Zusammenarbeitsgewohnheiten zu?',
  options: ['Datenschutzgrundverordnungsbeauftragte', 'Kurz', 'Auch kurz', 'Noch eins'],
};

test('fits 320 px without sideways scroll', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await guestPage(page, wide, viewOf(wide));
  await mount(<AppRoutes />, route);
  await reach(page);

  await expect(id(page, IDS.send)).toBeInViewport();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
  expect(await scroller(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test('can still be sent with text at 200 %', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await guestPage(page, wide, viewOf(wide));
  await mount(<AppRoutes />, route);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await reach(page);

  await expect(id(page, IDS.send)).toBeInViewport();
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

test('scrolls in its own pane on a wide screen', async ({ mount, page }) => {
  await page.setViewportSize({ width: 890, height: 626 });
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await toBottom(page);

  await expect(id(page, IDS.send)).toBeInViewport();
  const slide = (await id(page, GUEST_TEST_IDS.slide).boundingBox())!;
  const box = (await scroller(page).boundingBox())!;
  expect(box.y).toBeGreaterThan(slide.y + slide.height - 1);
  expect(await noSideways(page)).toBeLessThanOrEqual(0);
});

// Screenshots.

const phone = { width: 360, height: 746 };

test('screenshot: question card choosing', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await guestPage(page, open, viewOf(open));
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.send)).toBeVisible();
  await expect(page).toHaveScreenshot('question-card-choosing.png');
});

test('screenshot: question card sent', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await guestPage(page, open, answered());
  await mount(<AppRoutes />, route);
  await expect(id(page, IDS.sent)).toBeVisible();
  await toBottom(page);
  await expect(page).toHaveScreenshot('question-card-sent.png');
});

test('screenshot: question card offline', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await stubPollApi(page, { view: viewOf(open) });
  const component = await mount(slot());
  await fill(page, 'full');
  await component.update(slot({ status: 'reconnecting' }));
  await id(page, IDS.send).click();
  await expect(id(page, IDS.queued)).toBeVisible();
  await expect(id(page, IDS.scroll)).toHaveScreenshot('question-card-offline.png');
});

test('screenshot: question card closed part done', async ({ mount, page }) => {
  await page.setViewportSize(phone);
  const { api, component } = await card(page, mount, viewOf(open));
  await fill(page, 'part');
  api.setView(viewOf(closed, { tally: NOBODY }));
  await component.update(slot({ activity: closed }));
  await expect(id(page, IDS.notSent)).toBeVisible();
  await expect(id(page, IDS.scroll)).toHaveScreenshot('question-card-closed-part-done.png');
});
