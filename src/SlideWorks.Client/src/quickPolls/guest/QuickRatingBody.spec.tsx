import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import type { PollActivity } from '../../polls/types';
import { quickPollActivity } from '../../test-support/fixtures/quickPollStates';
import {
  aboveReactions,
  fitsAcross,
  stubQuickGuest,
  values,
  type QuickAnswered,
} from './QuickRatingNumberStubs';
import { QUICK_CARD_TEST_IDS as IDS, quickStarTestId } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = quickPollActivity('rating');
const card = (page: Page) => page.getByTestId(IDS.rating);
const star = (page: Page, value: number) =>
  card(page).getByRole('radio', { name: `${value} of 5` });
const tap = (page: Page, value: number) => page.getByTestId(quickStarTestId(value)).click();

async function guest(
  page: Page,
  mount: Mount,
  activity: PollActivity = open,
  answered: QuickAnswered = {},
  lang?: string,
) {
  const stubs = await stubQuickGuest(page, activity, answered, lang);
  await mount(<AppRoutes />, { hooksConfig: stubs.hooksConfig });
  await expect(card(page)).toBeVisible({ timeout: 15_000 });
  // The stars take taps once the first read has landed.
  if (activity.phase === 'open') {
    await expect(page.getByTestId(IDS.options)).toHaveAttribute('aria-disabled', 'false');
  }
  return stubs;
}

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

test('a tap on a star sends its value, and another star changes it', async ({ mount, page }) => {
  const { api } = await guest(page, mount);

  await tap(page, 4);
  await expect.poll(() => values(api)).toEqual([[4]]);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(star(page, 4)).toBeChecked();

  await tap(page, 2);
  await expect.poll(() => values(api)).toEqual([[4], [2]]);
  await expect(star(page, 2)).toBeChecked();
  await expect(star(page, 2)).toBeFocused();
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  expect(api.questionAnswers.map(({ revision }) => revision)).toEqual([0, 1]);
});

test('each star is named for a screen reader, between Low and High', async ({ mount, page }) => {
  await guest(page, mount);

  const stars = card(page).getByRole('radio');
  await expect(stars).toHaveCount(5);
  for (const value of [1, 2, 3, 4, 5]) {
    await expect(stars.nth(value - 1)).toHaveAccessibleName(`${value} of 5`);
  }
  await expect(page.getByTestId(IDS.ends)).toHaveText('LowHigh');
  await expect(page.getByTestId(IDS.options)).toHaveAccessibleName(
    'How confident are you about this?',
  );
});

test('the arrow keys move the pick and send it', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  await tap(page, 2);
  await expect.poll(() => values(api)).toEqual([[2]]);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();

  await page.keyboard.press('ArrowRight');

  await expect.poll(() => values(api)).toEqual([[2], [3]]);
  await expect(star(page, 3)).toBeChecked();
  await expect(star(page, 3)).toBeFocused();
});

// Holds the first send, so what is picked meanwhile is picked while it is out.
async function heldFirst(page: Page, mount: Mount) {
  const stubs = await guest(page, mount);
  stubs.api.queueAnswer({ hold: true });
  await tap(page, 2);
  await expect(page.getByTestId(IDS.sending)).toBeVisible();
  return stubs;
}

// The checked star and the focus are the same one.
async function onStar(page: Page, value: number) {
  await expect(star(page, value)).toBeChecked();
  await expect(star(page, value)).toBeFocused();
}

test('arrow keys while a send is out send the last star once it is through', async ({
  mount,
  page,
}) => {
  const { api } = await heldFirst(page, mount);

  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await onStar(page, 5);
  await api.release();

  await expect.poll(() => values(api)).toEqual([[2], [5]]);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await onStar(page, 5);
  expect(api.view.mine).toMatchObject({ values: [5], revision: 2 });
});

test('taps while a send is out send only the last one', async ({ mount, page }) => {
  const { api } = await heldFirst(page, mount);

  await tap(page, 4);
  await tap(page, 1);
  await onStar(page, 1);
  expect(values(api)).toEqual([[2]]);
  await api.release();

  await expect.poll(() => values(api)).toEqual([[2], [1]]);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await onStar(page, 1);
});

test('picking the star on its way again sends it once', async ({ mount, page }) => {
  const { api } = await heldFirst(page, mount);

  await tap(page, 4);
  await tap(page, 2);
  await api.release();

  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await onStar(page, 2);
  expect(values(api)).toEqual([[2]]);
});

test('Send again sends the star picked while the refused one was out', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' }, hold: true });
  await tap(page, 2);
  await expect(page.getByTestId(IDS.sending)).toBeVisible();
  await tap(page, 5);
  await api.release();

  await expect(page.getByTestId(IDS.failed)).toBeVisible();
  await expect(star(page, 5)).toBeChecked();
  expect(values(api)).toEqual([[2]]);
  await page.getByTestId(IDS.sendAgain).click();

  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  expect(values(api)).toEqual([[2], [5]]);
  await onStar(page, 5);
});

test('a close drops the star waiting for the send', async ({ mount, page }) => {
  const { api, close } = await heldFirst(page, mount);
  await tap(page, 5);

  close(quickPollActivity('rating', 'closed'));
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await api.release();

  await expect(page.getByTestId(IDS.failed)).toBeVisible();
  await expect(page.getByTestId(IDS.noAnswer)).toHaveCount(0);
  await expect(card(page).getByRole('radio')).toHaveCount(5);
  await expect(card(page).getByRole('radio', { checked: true })).toHaveCount(0);
  expect(values(api)).toEqual([[2]]);
});

test('a new round drops the star waiting for the send', async ({ mount, page }) => {
  const { api, push } = await heldFirst(page, mount);
  await tap(page, 5);

  push(quickPollActivity('rating', 'open', { round: 'round-two', number: 2 }));
  await expect(page.getByTestId(IDS.round)).toHaveText('Round 2');
  await api.release();

  await expect(page.getByTestId(IDS.options)).toHaveAttribute('aria-disabled', 'false');
  await expect(card(page).getByRole('radio', { checked: true })).toHaveCount(0);
  expect(values(api)).toEqual([[2]]);
});

test('the average and the count stay while a changed star is sending', async ({ mount, page }) => {
  const { api } = await guest(page, mount, open, { mine: 4, room: 3.7 });
  await expect(page.getByTestId(IDS.results)).toHaveText('Room 3.7');
  api.queueAnswer({ hold: true });

  await tap(page, 2);
  await expect(page.getByTestId(IDS.sending)).toBeVisible();

  await expect(page.getByTestId(IDS.results)).toHaveText('Room 3.7');
  await expect(page.getByTestId(IDS.answered)).toHaveText('34 answers so far');
  await api.release();
});

test('closed shows the guest’s answer and takes no more', async ({ mount, page }) => {
  const { api } = await guest(page, mount, quickPollActivity('rating', 'closed'), {
    mine: 4,
    room: 3.7,
  });

  await expect(star(page, 4)).toBeChecked();
  await expect(page.getByTestId(IDS.options)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(IDS.results)).toHaveText('Room 3.7');
  await expect(page.getByTestId(IDS.answered)).toHaveText('Final: 34 answers');
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await expect(page.getByTestId(IDS.sent)).toBeVisible();

  // Forced: Playwright waits out an aria-disabled control, and a finger does not.
  await page.getByTestId(quickStarTestId(1)).click({ force: true });
  await expect(star(page, 4)).toBeChecked();
  expect(api.questionAnswers).toEqual([]);
});

test('closed without an answer says so', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('rating', 'closed'), { room: 3.7 });

  await expect(page.getByTestId(IDS.noAnswer)).toBeVisible();
  await expect(card(page).getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(card(page).getByRole('radio')).toHaveCount(5);
});

test('the room’s average shows only when the phone is sent it', async ({ mount, page }) => {
  await guest(page, mount, quickPollActivity('rating', 'hidden'), { mine: 4 });
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(page.getByTestId(IDS.privacy)).toHaveText('No name is attached');
  await expect(page.getByTestId(IDS.results)).toHaveCount(0);
  await expect(page.getByTestId(IDS.answered)).toHaveCount(0);
});

test('shown results give the average and the count beside the answer', async ({ mount, page }) => {
  await guest(page, mount, open, { mine: 4, room: 3.7 });

  await expect(page.getByTestId(IDS.results)).toHaveText('Room 3.7');
  await expect(page.getByTestId(IDS.answered)).toHaveText('34 answers so far');
});

test('a star tapped offline is sent once when the connection is back', async ({ mount, page }) => {
  const { api, hub } = await guest(page, mount);
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  hub.refuseAudience('too_many_attempts');
  hub.drop();

  await tap(page, 2);
  await expect(page.getByTestId(IDS.queued)).toBeVisible();
  await tap(page, 5);
  await expect(star(page, 5)).toBeChecked();
  await expect(page.getByTestId(IDS.queued)).toHaveText(
    'You’re offline. Your answer is sent when you’re back.',
  );
  expect(api.questionAnswers).toEqual([]);
  hub.refuseAudience(undefined);

  await expect(page.getByTestId(IDS.sent)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(IDS.queued)).toHaveCount(0);
  expect(values(api)).toEqual([[5]]);
});

test('a waiting answer on a phone that is live doesn’t say it is offline', async ({
  mount,
  page,
}) => {
  const { api } = await guest(page, mount);
  api.queueAnswer({ networkDown: true });
  api.queueAnswer({ hold: true });

  await tap(page, 3);

  await expect(page.getByTestId(IDS.queued)).toHaveText('Sending your answer…');
  await aboveReactions(page, page.getByTestId(IDS.queued));
  await expect(page.getByTestId(IDS.noAnswer)).toHaveCount(0);
});

test('a refused answer says why above the reaction row, and sends again', async ({
  mount,
  page,
}) => {
  const { api } = await guest(page, mount);
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });

  await tap(page, 3);

  await aboveReactions(page, page.getByTestId(IDS.failed));
  await page.getByTestId(IDS.sendAgain).click();
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(star(page, 3)).toBeFocused();
  expect(values(api)).toEqual([[3], [3]]);
});

test('an answer given elsewhere asks which stands', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  api.setView({ ...api.view, mine: { picks: [], values: [1], revision: 1 } });

  await tap(page, 5);

  await aboveReactions(page, page.getByTestId(IDS.conflict));
  await expect(page.getByTestId(IDS.noAnswer)).toHaveCount(0);
  await page.getByTestId(IDS.sendIt).click();
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(star(page, 5)).toBeFocused();
  expect(values(api).at(-1)).toEqual([5]);
});

test('clearing a conflict shows the answer that counts', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  api.setView({ ...api.view, mine: { picks: [], values: [1], revision: 1 } });
  await tap(page, 5);

  await page.getByTestId(IDS.clear).click();

  await expect(star(page, 1)).toBeChecked();
  await expect(star(page, 1)).toBeFocused();
});

test('a sent answer is announced, and the question can take the focus', async ({ mount, page }) => {
  await guest(page, mount);
  const question = page.getByTestId(IDS.question);
  await expect(question).toHaveAttribute('data-question-heading');
  await question.focus();
  await expect(question).toBeFocused();
  const said = card(page).getByRole('status').filter({ hasText: 'Answer sent' });
  await expect(said).toHaveCount(0);

  await tap(page, 4);

  await expect(said).toHaveCount(1);
});

test('a new round clears the last answer', async ({ mount, page }) => {
  const { api, push } = await guest(page, mount);
  await tap(page, 4);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();

  push(quickPollActivity('rating', 'open', { round: 'round-two', number: 2 }));

  await expect(page.getByTestId(IDS.round)).toHaveText('Round 2');
  await expect(card(page).getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(card(page).getByRole('radio')).toHaveCount(5);
  await expect(page.getByTestId(IDS.sent)).toHaveCount(0);
  expect(api.questionAnswers).toHaveLength(1);
});

test('keeps a long question and every star inside 320 px at 200 % text', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const question = 'Datenschutzgrundverordnung: '.padEnd(120, 'wirklich ');
  const { api } = await guest(page, mount, quickPollActivity('rating', 'open', { question }));
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(page.getByTestId(IDS.question)).toHaveText(question);

  await fitsAcross(page, card(page));
  for (const value of [1, 2, 3, 4, 5]) {
    const box = (await page.getByTestId(quickStarTestId(value)).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  }
  await tap(page, 5);
  await expect.poll(() => values(api)).toEqual([[5]]);
});

const SCREENSHOTS: [string, PollActivity, QuickAnswered, string?][] = [
  ['stars', open, {}],
  ['stars-answered', open, { mine: 4, room: 3.7 }],
  ['stars-german', open, { mine: 4, room: 3.7 }, 'de'],
];

for (const [name, activity, answered, lang] of SCREENSHOTS) {
  test(`screenshot: quick rating, ${name}`, async ({ mount, page }) => {
    await guest(page, mount, activity, answered, lang);
    await expect(page.getByTestId(answered.mine ? IDS.sent : IDS.privacy)).toBeVisible();

    await expect(card(page)).toHaveScreenshot(`quick-rating-${name}.png`);
  });
}
