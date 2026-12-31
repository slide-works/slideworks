// Component tests only: the guest page with a quick Rating or Number on, over the stubbed hub and poll routes, for the
// two specs beside it, which mount the app and use the helpers.
import { expect, type Locator, type Page } from 'playwright/test';
import type { QuestionAnswer, QuestionTally } from '../../polls/guest/pollApi';
import type { GuestPollView, PollActivity } from '../../polls/types';
import { QA_REACTION_ROW_TEST_IDS } from '../../qa/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';

export type QuickAnswered = {
  // The guest's answer as the server holds it.
  mine?: number | null;
  // What the room has, when this phone is sent it.
  room?: number | null;
  answered?: number;
};

export async function stubQuickGuest(
  page: Page,
  activity: PollActivity,
  { mine = null, room = null, answered = 34 }: QuickAnswered = {},
  lang?: string,
) {
  const view = guestView('live');
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  const join = { json: { ...view, state } };
  await stubApi(page, {
    '/api/join/482913': join,
    ...(lang !== undefined && { [`/${lang}/api/join/482913`]: join }),
  });
  const held: QuestionAnswer | null =
    mine === null ? null : { picks: [], values: [mine], revision: 1 };
  const tally: QuestionTally = {
    type: 'pollTally',
    round: activity.round!,
    answered,
    counts: null,
    room: room === null ? null : [room],
  };
  const poll: GuestPollView = { activity, mine: held, tally, joinedLate: false };
  const api = await stubPollApi(page, { view: poll, hub });
  let seq = state.seq;
  const say = (next: PollActivity) =>
    hub.pushAudienceEvent({ ...state, type: 'audienceState', activity: next, seq: (seq += 1) });
  // A new activity, as the server tells it: nothing of this guest's is in the new view.
  const push = (next: PollActivity) => {
    api.setView({ activity: next, mine: null, tally: null, joinedLate: false });
    say(next);
  };
  const close = (next: PollActivity) => {
    api.setView({ ...api.view, activity: next });
    say(next);
  };
  const route = lang === undefined ? '/j/482913' : `/${lang}/j/482913`;
  return { hub, api, push, close, hooksConfig: { route, lang } };
}

export const values = (api: Awaited<ReturnType<typeof stubPollApi>>) =>
  api.questionAnswers.map((answer) => answer.values);

// The card scrolls with the page, so what became of an answer must be brought above the pinned reactions.
export async function aboveReactions(page: Page, message: Locator) {
  await expect(message).toBeInViewport({ ratio: 1 });
  const row = (await page.getByTestId(QA_REACTION_ROW_TEST_IDS.row).boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await message.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(row.y);
}

// Nothing sticks out sideways, of the page or of the card.
export async function fitsAcross(page: Page, card: Locator) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
}
