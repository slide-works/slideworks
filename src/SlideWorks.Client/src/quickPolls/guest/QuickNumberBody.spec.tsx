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
import { QUICK_CARD_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = quickPollActivity('number');
const closed = quickPollActivity('number', 'closed');
const card = (page: Page) => page.getByTestId(IDS.number);
const field = (page: Page) => page.getByTestId(IDS.input);
const range = (page: Page) => page.getByTestId(IDS.range);
const send = (page: Page) => page.getByTestId(IDS.send);

const RANGE = 'From 0 to 100';
const WRONG = 'Type a whole number from 0 to 100.';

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
  // The field takes typing once the first read has landed.
  if (activity.phase === 'open' && answered.mine === undefined) {
    await expect(field(page)).toBeEditable();
  }
  return stubs;
}

test.beforeEach(async ({ page }) => {
  await page.evaluate(() => localStorage.clear());
});

test('a number out of range says so and sends nothing', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  await expect(range(page)).toHaveText(RANGE);
  await expect(send(page)).toBeDisabled();

  await field(page).fill('101');
  await expect(range(page)).toHaveText(WRONG);
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(send(page)).toBeDisabled();
  await field(page).press('Enter');

  // The next number is the only one that goes.
  await field(page).fill('100');
  await expect(range(page)).toHaveText(RANGE);
  await field(page).press('Enter');
  await expect.poll(() => values(api)).toEqual([[100]]);
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
});

test('sends the number, and changes it', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  await expect(field(page)).toHaveAccessibleName('Your number');
  await expect(field(page)).toHaveAttribute('inputmode', 'numeric');

  await field(page).fill('40');
  await send(page).click();

  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(field(page)).toHaveValue('40');
  await expect(field(page)).not.toBeEditable();
  await expect(range(page)).toHaveText('Your number');
  await expect(send(page)).toHaveCount(0);
  await expect(card(page).locator(':focus')).toHaveCount(1);

  await page.getByTestId(IDS.change).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toBeEditable();
  await field(page).fill('7');
  await send(page).click();

  await expect.poll(() => values(api)).toEqual([[40], [7]]);
  await expect(field(page)).toHaveValue('7');
});

test('closed shows the guest’s answer and takes no more', async ({ mount, page }) => {
  const { api } = await guest(page, mount, closed, { mine: 40 });

  await expect(field(page)).toHaveValue('40');
  await expect(field(page)).not.toBeEditable();
  await expect(range(page)).toHaveText('Your number');
  await expect(page.getByTestId(IDS.answered)).toHaveText('Final: 34 answers');
  await expect(page.getByTestId(IDS.state)).toHaveText('Closed');
  await expect(send(page)).toHaveCount(0);
  await expect(page.getByTestId(IDS.change)).toHaveCount(0);
  expect(api.questionAnswers).toEqual([]);
});

test('a number never sent is not shown once the poll closes', async ({ mount, page }) => {
  const { close } = await guest(page, mount);
  await field(page).fill('40');

  close(closed);

  await expect(page.getByTestId(IDS.noAnswer)).toBeVisible();
  await expect(field(page)).toHaveValue('');
});

test('results shown count the answers, and hidden ones don’t', async ({ mount, page }) => {
  const { close } = await guest(page, mount, open, { mine: 40 });
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
  await expect(page.getByTestId(IDS.privacy)).toHaveText('No name is attached');

  close({ ...open, roomSeesCounts: true });

  await expect(page.getByTestId(IDS.answered)).toHaveText('34 answers so far');
});

test('a number sent offline goes once when the connection is back', async ({ mount, page }) => {
  const { api, hub } = await guest(page, mount);
  await expect.poll(() => hub.audienceJoins.length).toBe(1);
  hub.refuseAudience('too_many_attempts');
  hub.drop();

  await field(page).fill('40');
  await send(page).click();
  await expect(page.getByTestId(IDS.queued)).toBeVisible();
  await expect(page.getByTestId(IDS.noAnswer)).toHaveCount(0);
  expect(api.questionAnswers).toEqual([]);
  hub.refuseAudience(undefined);

  await expect(page.getByTestId(IDS.sent)).toBeVisible({ timeout: 15_000 });
  expect(values(api)).toEqual([[40]]);
});

test('the range can be 0 to 1,000,000,000', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const wide: PollActivity = {
    ...open,
    ask: { type: 'guess', lowest: 0, highest: 1_000_000_000 },
  };
  const { api } = await guest(page, mount, wide);
  await expect(range(page)).toHaveText('From 0 to 1,000,000,000');

  await field(page).fill('1000000001');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await field(page).fill('1,000,000,000');
  // All ten digits are in view.
  expect(await field(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(
    0,
  );
  await send(page).click();

  await expect.poll(() => values(api)).toEqual([[1_000_000_000]]);
});

test('a new round clears the last answer', async ({ mount, page }) => {
  const { push } = await guest(page, mount);
  await field(page).fill('40');
  await send(page).click();
  await expect(page.getByTestId(IDS.sent)).toBeVisible();

  push(quickPollActivity('number', 'open', { round: 'round-two', number: 2 }));

  await expect(page.getByTestId(IDS.round)).toHaveText('Round 2');
  await expect(field(page)).toBeEditable();
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId(IDS.sent)).toHaveCount(0);
});

test('a refused number says why above the reaction row', async ({ mount, page }) => {
  const { api } = await guest(page, mount);
  api.queueAnswer({ status: 429, json: { error: 'too_many_answers' } });
  await field(page).fill('40');

  await send(page).click();

  await aboveReactions(page, page.getByTestId(IDS.failed));
  await page.getByTestId(IDS.sendAgain).click();
  await expect(page.getByTestId(IDS.sent)).toBeVisible();
});

test('keeps a long question and the field inside 320 px at 200 % text', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const question = 'Datenschutzgrundverordnung: '.padEnd(120, 'wirklich ');
  const { api } = await guest(page, mount, quickPollActivity('number', 'open', { question }));
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await expect(page.getByTestId(IDS.question)).toHaveText(question);

  await fitsAcross(page, card(page));
  await field(page).fill('40');
  await send(page).click();
  await expect.poll(() => values(api)).toEqual([[40]]);
});

test('typing brings Send above the reaction row on a short phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await guest(page, mount);

  await field(page).focus();

  await aboveReactions(page, send(page));
  await expect(field(page)).toBeInViewport({ ratio: 1 });
});

test('the focus stays in the card when the poll closes under Send', async ({ mount, page }) => {
  const { close } = await guest(page, mount);
  await field(page).fill('40');
  await send(page).focus();

  close(closed);

  await expect(send(page)).toHaveCount(0);
  await expect(card(page).locator(':focus')).toHaveCount(1);
});

const SCREENSHOTS: [string, QuickAnswered, string?][] = [
  ['number', {}],
  ['number-answered', { mine: 40 }],
  ['number-german', { mine: 40 }, 'de'],
];

for (const [name, answered, lang] of SCREENSHOTS) {
  test(`screenshot: quick number, ${name}`, async ({ mount, page }) => {
    await guest(page, mount, open, answered, lang);
    await expect(page.getByTestId(answered.mine ? IDS.sent : IDS.privacy)).toBeVisible();

    await expect(card(page)).toHaveScreenshot(`quick-number-${name}.png`);
  });
}
