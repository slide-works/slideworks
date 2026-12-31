import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { QA_REACTION_ROW_TEST_IDS } from '../../qa/testIds';
import { guestView } from '../../test-support/fixtures/guestStates';
import { quickPollActivity } from '../../test-support/fixtures/quickPollStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubPollApi } from '../../test-support/stubPollApi';
import { POLL_CARD_TEST_IDS } from '../../polls/testIds';
import type { GuestPollView, PollActivity } from '../../polls/types';
import {
  QUICK_CARD_TEST_IDS,
  quickOptionTestId,
  quickPercentTestId,
  quickYouTestId,
} from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const view = guestView('live');
const TYPED = ['Tabs', 'Spaces', 'C', 'D'];
const percents = (page: Page) => page.locator('[data-testid^="quick-card-percent-"]');
const option = (page: Page, position: number) => page.getByTestId(quickOptionTestId(position));
const card = (page: Page) => page.getByTestId(QUICK_CARD_TEST_IDS.choice);

// The guest page with a quick poll on: the real session over the stubbed hub and poll routes.
async function guest(
  page: Page,
  mount: Mount,
  activity: PollActivity,
  {
    mine = null,
    counts = null,
    joinedLate = false,
  }: { mine?: number[] | null; counts?: number[] | null; joinedLate?: boolean } = {},
  lang?: string,
) {
  const state = { ...view.state, activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  await stubApi(page, { '/api/join/482913': { json: { ...view, state } } });
  const answered = counts?.reduce((sum, count) => sum + count, 0) ?? 34;
  const poll: GuestPollView = {
    activity,
    mine: mine && { picks: mine, revision: 1 },
    tally: { type: 'pollTally', round: activity.round!, answered, counts },
    joinedLate,
  };
  const api = await stubPollApi(page, { view: poll, hub });
  await mount(<AppRoutes />, {
    hooksConfig: { route: lang ? `/${lang}/j/482913` : '/j/482913', lang },
  });
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  if (activity.phase === 'open') await expect(option(page, 0)).toBeEnabled();
  const push = (next: PollActivity) => {
    api.setView({ activity: next, mine: null, tally: null, joinedLate: false });
    hub.pushActivity(next);
  };
  return { hub, api, state, push };
}

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

test('a tap sends the pick, and a second tap on another changes it', async ({ mount, page }) => {
  const { api } = await guest(page, mount, quickPollActivity('yesNo'));

  await option(page, 0).check();
  await expect.poll(() => api.answers.map(({ picks }) => picks)).toEqual([[0]]);
  await expect(page.getByTestId(quickYouTestId(0))).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toBeVisible();

  await option(page, 1).check();
  await expect.poll(() => api.answers.map(({ picks }) => picks)).toEqual([[0], [1]]);
  await expect(page.getByTestId(quickYouTestId(1))).toBeVisible();
  await expect(page.getByTestId(quickYouTestId(0))).toHaveCount(0);
  await expect(option(page, 1)).toBeFocused();
});

test('closed shows the guest’s answer and takes no more', async ({ mount, page }) => {
  const { api } = await guest(page, mount, quickPollActivity('yesNo', 'closed'), {
    mine: [1],
    counts: [26, 12],
  });

  await expect(option(page, 1)).toBeChecked();
  await expect(page.getByTestId(quickYouTestId(1))).toBeVisible();
  await expect(option(page, 0)).toBeDisabled();
  await expect(option(page, 1)).toBeDisabled();
  await expect(page.getByTestId(quickPercentTestId(0))).toHaveText('68%');
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.answered)).toHaveText('Final: 38 answers');
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.state)).toHaveText('Closed');
  expect(api.answers).toEqual([]);
});

test('closed without an answer says so', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('yesNo', 'closed'), { counts: [26, 12] });

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.noAnswer)).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toHaveCount(0);
});

test('hidden results never show a percentage', async ({ mount, page }) => {
  const { api } = await guest(page, mount, quickPollActivity('yesNo', 'hidden'));
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.privacy)).toHaveText('No name is attached');
  await expect(percents(page)).toHaveCount(0);

  await option(page, 0).check();
  await expect.poll(() => api.answers.length).toBe(1);
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toBeVisible();
  await expect(percents(page)).toHaveCount(0);
  await expect(card(page)).not.toContainText('%');
});

test('shown results give each answer its percentage once the guest has answered', async ({
  mount,
  page,
}) => {
  await guest(page, mount, quickPollActivity('yesNo'), { counts: [26, 12] });
  await expect(option(page, 0)).toBeEnabled();
  await expect(percents(page)).toHaveCount(0);

  await option(page, 0).check();

  await expect(percents(page)).toHaveText(['68%', '32%']);
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.answered)).toHaveText('38 answers so far');
});

test('Thai shows a preset’s texts in Thai and typed texts as typed', async ({ mount, page }) => {
  const { push } = await guest(page, mount, quickPollActivity('yesNo'), {}, 'th');
  const options = page.getByTestId(QUICK_CARD_TEST_IDS.options);
  await expect(options).toContainText('ใช่');
  await expect(options).not.toContainText('Yes');

  push(quickPollActivity('abcd'));

  await expect(options).toContainText('Tabs');
  await expect(options).toContainText('Spaces');
});

test('a blank question shows the line that stands in for it', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('yesNo', 'open', { question: '' }));

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.question)).toHaveText(
    'Answer the presenter’s question',
  );
});

test('a pick made offline is sent once when the connection is back', async ({ mount, page }) => {
  const { api, hub } = await guest(page, mount, quickPollActivity('yesNo'));
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  hub.refuseAudience('too_many_attempts');
  hub.drop();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.choice)).toBeVisible();

  await option(page, 0).check();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.queued)).toBeVisible();
  expect(api.answers).toEqual([]);
  hub.refuseAudience(undefined);

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.queued)).toHaveCount(0);
  expect(api.answers.map(({ picks }) => picks)).toEqual([[0]]);
});

test('a poll that closes while the answer is on its way says it wasn’t sent', async ({
  mount,
  page,
}) => {
  const { api, hub } = await guest(page, mount, quickPollActivity('yesNo'));
  api.queueAnswer({ hold: true });
  await option(page, 0).check();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sending)).toBeVisible();

  const closed = quickPollActivity('yesNo', 'closed');
  api.setView({ ...api.view, activity: closed });
  hub.pushActivity(closed);
  await expect(option(page, 0)).toBeDisabled();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sending)).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.noAnswer)).toHaveCount(0);
  await api.release();

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.failed)).toBeVisible();
  await expect(option(page, 0)).not.toBeChecked();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toHaveCount(0);
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.noAnswer)).toHaveCount(0);
  await expect(card(page)).toContainText(HEADLINE);
});

const HEADLINE = 'Your answer wasn’t sent.';

test('a late joiner whose re-read fails is still told they joined late', async ({
  mount,
  page,
}) => {
  const closed = quickPollActivity('yesNo', 'closed');
  const { api, hub } = await guest(page, mount, closed, { joinedLate: true });
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.joinedLate)).toBeVisible();

  api.queueGet({ status: 500 });
  hub.pushActivity({ ...closed, roomSeesCounts: !closed.roomSeesCounts });

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.failed)).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.joinedLate)).toBeVisible();
  await expect(card(page)).not.toContainText(HEADLINE);
});

test('a failed read never says an untapped answer wasn’t sent', async ({ mount, page }) => {
  const open = quickPollActivity('yesNo');
  const { api, hub } = await guest(page, mount, open);

  api.queueGet({ status: 500 });
  hub.pushActivity({ ...open, roomSeesCounts: !open.roomSeesCounts });

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.failed)).toBeVisible();
  await expect(card(page)).not.toContainText(HEADLINE);
});

test('a waiting answer never says that none was sent', async ({ mount, page }) => {
  const { api, hub } = await guest(page, mount, quickPollActivity('yesNo'));
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  hub.refuseAudience('too_many_attempts');
  hub.drop();
  await option(page, 0).check();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.queued)).toBeVisible();

  const closed = quickPollActivity('yesNo', 'closed');
  api.setView({ ...api.view, activity: closed });
  hub.pushActivity(closed);

  await expect(option(page, 0)).toBeDisabled();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.queued)).toBeVisible();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.noAnswer)).toHaveCount(0);
});

// The card scrolls with the page, so what became of an answer must be brought above the pinned reactions.
const aboveReactions = async (page: Page, message: Locator) => {
  await expect(message).toBeInViewport({ ratio: 1 });
  const row = (await page.getByTestId(QA_REACTION_ROW_TEST_IDS.row).boundingBox())!;
  await expect
    .poll(async () => {
      const box = (await message.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(row.y);
};
const FIVE = quickPollActivity('agree', 'open', { question: 'Ship it?' });

test('brings a refused answer’s message above the reaction row', async ({ mount, page }) => {
  const { api } = await guest(page, mount, FIVE);
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });

  await option(page, 0).check();

  await aboveReactions(page, page.getByTestId(QUICK_CARD_TEST_IDS.failed));
});

test('brings a conflicting answer’s question above the reaction row', async ({ mount, page }) => {
  const { api } = await guest(page, mount, FIVE);
  api.setView({ ...api.view, mine: { picks: [3], revision: 1 } });

  await option(page, 0).check();

  await aboveReactions(page, page.getByTestId(POLL_CARD_TEST_IDS.conflict));
});

test('brings a waiting answer’s note above the reaction row', async ({ mount, page }) => {
  const { api } = await guest(page, mount, FIVE);
  api.queueAnswer({ networkDown: true });
  api.queueAnswer({ hold: true });

  await option(page, 0).check();

  await aboveReactions(page, page.getByTestId(QUICK_CARD_TEST_IDS.queued));
});

test('the question can take the focus, and a sent answer is announced', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('yesNo'));
  const question = page.getByTestId(QUICK_CARD_TEST_IDS.question);
  await expect(question).toHaveAttribute('data-question-heading');
  await question.focus();
  await expect(question).toBeFocused();
  const said = card(page).getByRole('status').filter({ hasText: 'Answer sent' });
  await expect(said).toHaveCount(0);

  await option(page, 0).check();

  await expect(said).toHaveCount(1);
});

test('a typed answer’s letter is part of its name', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('abcd'));

  await expect(option(page, 1)).toHaveAccessibleName('B, Spaces Which would you pick?');
  await expect(option(page, 2)).toHaveAccessibleName('C Which would you pick?');
});

test('a new round clears the last pick', async ({ mount, page }) => {
  const { push, api } = await guest(page, mount, quickPollActivity('yesNo'));
  await option(page, 0).check();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toBeVisible();

  push(quickPollActivity('yesNo', 'open', { round: 'round-two', number: 2 }));

  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.round)).toHaveText('Round 2');
  await expect(option(page, 0)).toBeEnabled();
  await expect(option(page, 0)).not.toBeChecked();
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toHaveCount(0);
  expect(api.answers).toHaveLength(1);
});

test('keeps four 60-character answers inside the card at 320 px, each one tappable', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const long = Array.from({ length: 4 }, (_, i) =>
    `${i + 1} Datenschutzgrundverordnungsbeauftragte für Änderungen`.padEnd(60, 'x'),
  );
  const { api } = await guest(page, mount, quickPollActivity('abcd', 'open', { options: long }));
  await expect(page.getByTestId(QUICK_CARD_TEST_IDS.options)).toContainText(long[3]!);

  await option(page, 3).check();

  await expect.poll(() => api.answers.map(({ picks }) => picks)).toEqual([[3]]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);
  expect(await card(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

const SCREENSHOTS = [
  ['yes-no', quickPollActivity('yesNo'), [0], [26, 12], undefined],
  ['agree', quickPollActivity('agree'), [1], [9, 17, 6, 3, 1], undefined],
  [
    'letters',
    quickPollActivity('abcd', 'open', {
      options: ['A', 'B', 'C', 'D'],
      quick: { preset: 'abcd', typed: false },
    }),
    [1],
    [8, 14, 9, 2],
    undefined,
  ],
  [
    'letters-with-texts',
    quickPollActivity('abcd', 'open', { options: TYPED }),
    [1],
    [8, 14, 9, 2],
    undefined,
  ],
  ['thai', quickPollActivity('yesNoNotSure'), [0], [18, 11, 7], 'th'],
] as const;

for (const [name, activity, mine, counts, lang] of SCREENSHOTS) {
  test(`screenshot: quick choice, ${name}`, async ({ mount, page }) => {
    await guest(page, mount, activity, { mine: [...mine], counts: [...counts] }, lang);
    await expect(page.getByTestId(QUICK_CARD_TEST_IDS.sent)).toBeVisible();

    await expect(card(page)).toHaveScreenshot(`quick-choice-${name}.png`);
  });
}
