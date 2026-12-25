import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { GUEST_TEST_IDS } from '../../../guest/testIds';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import { questionActivity, questionGuestView } from '../../../test-support/fixtures/questionStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { QUESTION_CARD_TEST_IDS as CARD } from '../testIds';
import { GUESS_INPUT_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

const open = questionActivity('guess');
const closed: PollActivity = { ...open, phase: 'closed', roomSeesCounts: true };
const shown: PollActivity = { ...closed, answer: 137 };
const choosing: GuestPollView = { activity: open, mine: null, tally: null, joinedLate: false };
const sentView = questionGuestView('guess');
const standing = { others: 37, further: 29 };
// The server's view of a closed round that shows its number, for a guest who guessed 150.
const revealed: GuestPollView = { ...sentView, activity: shown, guess: standing };

const id = (page: Page, testId: string) => page.getByTestId(testId);
const field = (page: Page) => id(page, IDS.field);
const range = (page: Page) => id(page, IDS.range);
const send = (page: Page) => id(page, CARD.send);

const RANGE = 'Type a whole number from 0 to 500.';

// The guest page with a guess on screen, over the stub routes and hub. `say` tells the phone a new activity.
async function guestPage(page: Page, mount: Mount, poll: GuestPollView, lang = 'en') {
  const view = guestView('live');
  const state = { ...view.state, activity: poll.activity };
  const hub = await stubDeckHub(page, { audience: { state } });
  const join = { json: { ...view, state } };
  await stubApi(page, {
    '/api/join/482913': join,
    ...(lang !== 'en' && { [`/${lang}/api/join/482913`]: join }),
  });
  const api = await stubPollApi(page, { view: poll, hub });
  const prefix = lang === 'en' ? '' : `/${lang}`;
  await mount(<AppRoutes />, { hooksConfig: { route: `${prefix}/j/482913`, lang } });
  await expect(id(page, IDS.input)).toBeVisible();
  let seq = state.seq;
  const say = (activity: PollActivity) =>
    hub.pushAudienceEvent({ ...state, type: 'audienceState', activity, seq: (seq += 1) });
  return Object.assign(api, { hub, say });
}

test('sends the number typed', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await expect(id(page, CARD.kind)).toHaveText('Guess the number');
  await expect(field(page)).toHaveAccessibleName('Your guess');
  await expect(field(page)).toHaveAttribute('inputmode', 'numeric');
  await expect(field(page)).toHaveAttribute('type', 'text');
  await expect(send(page)).toBeDisabled();

  await field(page).pressSequentially('007');
  await expect(field(page)).toHaveValue('007');
  await send(page).click();

  await expect(id(page, CARD.sent)).toBeVisible();
  await expect(field(page)).toHaveValue('007');
  await expect(field(page)).toHaveAttribute('aria-disabled', 'true');
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [7], revision: 0 }]);
});

test('sends with Enter when the number is right, and keeps the focus', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await field(page).fill('501');
  await field(page).press('Enter');
  await expect(range(page)).toHaveText(RANGE);
  await expect(send(page)).toBeDisabled();

  await field(page).fill('0');
  // The Enter that takes a word in an input method, as Chromium and then as Safari sends it.
  await field(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await field(page).dispatchEvent('keydown', { key: 'Enter', keyCode: 229 });
  await expect(send(page)).toBeEnabled();
  expect(api.questionAnswers).toEqual([]);
  await field(page).press('Enter');

  await expect(id(page, CARD.sent)).toBeVisible();
  await expect(field(page)).toBeFocused();
  expect(api.questionAnswers).toEqual([{ round: open.round, values: [0], revision: 0 }]);
});

test('says why a number can’t be sent', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await expect(range(page)).toHaveText(RANGE);
  await expect(field(page)).toHaveAccessibleDescription(RANGE);
  await expect(field(page)).toHaveAttribute('aria-invalid', 'false');
  // The focus brings the field into view, so measure from there.
  await field(page).focus();
  const before = await range(page).boundingBox();

  for (const typed of ['5000', '-1', '1.5', 'ten']) {
    await field(page).fill(typed);
    await expect(field(page)).toHaveValue(typed);
    await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(send(page)).toBeDisabled();
  }
  // The same words in the same place, now marked as the error.
  await expect(range(page)).toHaveText(RANGE);
  await expect(range(page)).toHaveClass(/bg-\(--sw-bad-soft\)/);
  expect(await range(page).boundingBox()).toEqual(before);

  await field(page).fill('');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'false');
  await expect(range(page)).not.toHaveClass(/bg-\(--sw-bad-soft\)/);
  await expect(send(page)).toBeDisabled();
  expect(api.questionAnswers).toEqual([]);
});

test('reads a pasted number with grouping marks', async ({ mount, page }) => {
  const wide: PollActivity = { ...open, ask: { type: 'guess', lowest: 0, highest: 2000 } };
  const api = await guestPage(page, mount, { ...choosing, activity: wide });

  await field(page).fill(' 1,000 ');
  await expect(field(page)).toHaveValue(' 1,000 ');
  await send(page).click();

  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers.map((a) => a.values)).toEqual([[1000]]);
});

test('reads 1.000 as a thousand in German, and 1,5 as no whole number', async ({ mount, page }) => {
  const wide: PollActivity = { ...open, ask: { type: 'guess', lowest: 0, highest: 2000 } };
  const api = await guestPage(page, mount, { ...choosing, activity: wide }, 'de');

  await field(page).fill('1,5');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await field(page).fill('1.000');
  await field(page).press('Enter');

  await expect(id(page, CARD.sent)).toBeVisible();
  expect(api.questionAnswers.map((a) => a.values)).toEqual([[1000]]);
});

test('shows a saved answer, and takes its place again after Clear', async ({ mount, page }) => {
  const api = await guestPage(page, mount, sentView);
  await expect(field(page)).toHaveValue('150');
  await id(page, CARD.change).click();
  await field(page).fill('200');
  api.queueAnswer({ status: 409, json: { error: 'stale', current: sentView } });
  await send(page).or(id(page, CARD.sendIt)).click();

  await id(page, CARD.clear).click();

  await expect(field(page)).toHaveValue('150');
});

const wideRange: PollActivity = { ...open, ask: { type: 'guess', lowest: 0, highest: 2000 } };

// The guest picks a language in the sheet.
async function pick(page: Page, language: string) {
  await id(page, GUEST_TEST_IDS.languageChip).click();
  await page.locator(`[data-language="${language}"]`).click();
  await expect(id(page, GUEST_TEST_IDS.languageSheet)).toHaveCount(0);
}

const RANGE_IN = { en: 'Type a whole number', es: 'Escribe un número entero' } as const;

for (const [name, from, to, wrong] of [
  ['right in Spanish, then read in English', 'es', 'en', false],
  ['refused in English, then read in Spanish', 'en', 'es', true],
] as const) {
  test(`says the same of a number typed ${name}`, async ({ mount, page }) => {
    const api = await guestPage(page, mount, { ...choosing, activity: wideRange });
    if (from !== 'en') await pick(page, from);
    await expect(range(page)).toContainText(RANGE_IN[from]);
    await field(page).fill('1.000');
    await expect(field(page)).toHaveAttribute('aria-invalid', String(wrong));

    await pick(page, to);

    await expect(range(page)).toContainText(RANGE_IN[to]);
    await expect(field(page)).toHaveValue('1.000');
    await expect(field(page)).toHaveAttribute('aria-invalid', String(wrong));
    await expect(send(page)).toBeEnabled({ enabled: !wrong });
    expect(api.questionAnswers).toEqual([]);
  });
}

test('empties a number that can’t be sent at Clear', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await field(page).fill('12');
  api.queueAnswer({ status: 409, json: { error: 'stale', current: choosing } });
  await send(page).click();
  await expect(id(page, CARD.conflict)).toBeVisible();
  await field(page).fill('5000');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');

  await id(page, CARD.clear).click();

  await expect(send(page)).toBeDisabled();
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'false');
});

test('tells a screen reader the real number once, each time it is shown', async ({
  mount,
  page,
}) => {
  await page.clock.install();
  const api = await guestPage(page, mount, { ...sentView, activity: closed });
  const status = id(page, IDS.status);
  await expect(status).toHaveRole('status');
  await expect(status).toHaveAttribute('aria-atomic', 'false');
  await expect(status).toBeEmpty();
  // What changes in the region from here on, which is what is said.
  await status.evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver((changes) => {
      for (const change of changes)
        for (const node of change.type === 'characterData' ? [change.target] : change.addedNodes)
          said.push(node.textContent ?? '');
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
  const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said.splice(0));
  api.setView(revealed);
  api.queueGet({ hold: true });

  api.say(shown);

  await expect(status).toContainText('You said 150, which is 13 away.');
  expect(await said()).toEqual(['The real number is', '137', 'You said 150, which is 13 away.']);
  const reads = api.gets;
  await page.clock.runFor(3000);
  await expect.poll(() => api.gets).toBe(reads + 1);
  await api.release();
  await expect(status).toContainText('further off');
  // The number isn't said again.
  expect(await said()).toEqual([
    'You said 150, which is 13 away. 29 of the other 37 were further off.',
  ]);

  api.setView({ ...sentView, activity: closed });
  api.say(closed);
  await expect(status).toBeEmpty();
  await said();
  api.setView({ ...revealed, activity: { ...closed, answer: 0 } });
  api.say({ ...closed, answer: 0 });

  await expect(status).toContainText('You said 150, which is 150 away.');
  expect(await said()).toEqual(['The real number is', '0', 'You said 150, which is 150 away.']);
});

test('leaves a guest who zooms in where they are', async ({ mount, page }) => {
  await guestPage(page, mount, choosing);
  await field(page).focus();
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    visualViewport!.addEventListener('resize', () => (document.body.dataset.zoomed = 'yes'));
  });
  const zoom = await page.context().newCDPSession(page);

  await zoom.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2.5 });

  await expect(page.locator('body')).toHaveAttribute('data-zoomed', 'yes');
  expect(await page.evaluate(() => visualViewport!.scale)).toBe(2.5);
  expect(await page.evaluate(() => visualViewport!.offsetTop)).toBe(0);
});

test('says how close the guess was once the answer is shown', async ({ mount, page }) => {
  await page.clock.install();
  const api = await guestPage(page, mount, { ...sentView, activity: closed });
  await expect(field(page)).toHaveValue('150');
  await field(page).focus();
  const reads = api.gets;
  // The second read is held, so the card shows what it has before the standing comes.
  api.setView(revealed);
  api.queueGet({ hold: true });

  api.say(shown);

  await expect(id(page, IDS.answer)).toHaveText('137');
  await expect(id(page, IDS.input)).toContainText('The real number is');
  await expect(id(page, IDS.said)).toHaveText('You said 150, which is 13 away.');
  await expect(field(page)).toHaveCount(0);
  await expect(id(page, IDS.input)).toBeFocused();
  await page.clock.runFor(3000);
  await expect.poll(() => api.gets).toBe(reads + 1);
  await api.release();
  await expect(id(page, IDS.said)).toHaveText(
    'You said 150, which is 13 away. 29 of the other 37 were further off.',
  );

  // Hidden again, then shown with another number.
  api.setView({ ...sentView, activity: closed });
  api.say(closed);
  await expect(field(page)).toHaveValue('150');
  await expect(id(page, IDS.answer)).toHaveCount(0);
  api.setView({
    ...revealed,
    activity: { ...closed, answer: 0 },
    guess: { others: 1, further: 0 },
  });
  api.say({ ...closed, answer: 0 });
  await expect(id(page, IDS.answer)).toHaveText('0');
  await expect(id(page, IDS.said)).toHaveText('You said 150, which is 150 away.');
  await page.clock.runFor(3000);
  await expect(id(page, IDS.said)).toHaveText(
    'You said 150, which is 150 away. The one other answer wasn’t further off.',
  );
  await page.clock.runFor(60_000);
  expect(api.gets).toBe(reads + 2);
});

for (const [name, guess, others, said] of [
  ['exactly right', 137, 37, 'You said 137. That’s it.'],
  ['nobody else', 0, 0, 'You said 0, which is 137 away. Nobody else answered.'],
  [
    'one other guest',
    140,
    1,
    'You said 140, which is 3 away. The one other answer was further off.',
  ],
] as const) {
  test(`says it for ${name}`, async ({ mount, page }) => {
    await guestPage(page, mount, {
      ...revealed,
      mine: { picks: [], values: [guess], revision: 1 },
      guess: { others, further: others === 1 ? 1 : 0 },
    });

    await expect(id(page, IDS.said)).toHaveText(said);
  });
}

test('shows only the number to a guest who sent none', async ({ mount, page }) => {
  await page.clock.install();
  const api = await guestPage(page, mount, { ...choosing, activity: closed });
  await expect(field(page)).toHaveAttribute('aria-disabled', 'true');
  const reads = api.gets;
  api.setView({ ...choosing, activity: shown });

  api.say(shown);

  await expect(id(page, IDS.answer)).toHaveText('137');
  await expect(id(page, IDS.said)).toHaveCount(0);
  await page.clock.runFor(60_000);
  expect(api.gets).toBe(reads);
});

test('doesn’t call a number that was typed and never sent the guest’s', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await field(page).fill('99');
  api.setView({ ...choosing, activity: closed });
  api.say(closed);
  await expect(id(page, CARD.notSent)).toBeVisible();

  api.say(shown);

  await expect(id(page, IDS.answer)).toHaveText('137');
  await expect(id(page, IDS.said)).toHaveCount(0);
});

test('keeps the focus in the field through a reconnect and a close', async ({ mount, page }) => {
  const api = await guestPage(page, mount, choosing);
  await field(page).fill('12');
  await expect(field(page)).toBeFocused();
  api.queueGet({ hold: true });
  const reads = api.gets;

  api.hub.drop();

  await expect.poll(() => api.gets).toBe(reads + 1);
  await expect(field(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(field(page)).toBeFocused();
  await api.release();
  await expect(field(page)).toHaveAttribute('aria-disabled', 'false');
  await expect(field(page)).toBeFocused();

  api.setView({ ...choosing, activity: closed });
  api.say(closed);

  await expect(id(page, CARD.notSent)).toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('12');
});

// Common phones, and what is left of each when a keyboard is up. A headless browser has no keyboard. On an iPhone and in
// Chrome for Android a keyboard shrinks only the visual viewport, which Playwright and Chromium's device emulation can't
// do at a scale of 1, so the whole window shrinks here. A real phone is still to be checked.
for (const [width, height, keyboard] of [
  [360, 640, 260],
  [360, 740, 300],
  [375, 667, 260],
  [390, 844, 330],
  [320, 568, 216],
] as const) {
  test(`shows the field, its range and Send together at ${width} x ${height}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await guestPage(page, mount, choosing);
    await page.evaluate(() => document.fonts.ready);

    await field(page).tap();
    await page.setViewportSize({ width, height: height - keyboard });
    await field(page).pressSequentially('5000');

    // The scroll stops on a whole pixel, which can leave a part of one outside.
    for (const part of [field(page), range(page), send(page)])
      await expect(part).toBeInViewport({ ratio: 0.98 });
  });
}

// Words that are wider than what holds them, which the browser then breaks in two.
const cut = (page: Page) =>
  id(page, CARD.card).evaluate((card) => {
    const broken: string[] = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const word of node.textContent!.matchAll(/[\p{Script=Latin}\p{N}]{2,}/gu)) {
        const range = document.createRange();
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        if (range.getClientRects().length > 1) broken.push(word[0]);
      }
    }
    return broken;
  });

for (const [lang, font] of [
  ['en', '200%'],
  ['de', '100%'],
  ['de', '200%'],
  ['th', '200%'],
] as const) {
  test(`fits 320 px in ${lang} with text at ${font}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const wide: PollActivity = {
      ...shown,
      ask: { type: 'guess', lowest: 0, highest: 2_000_000_000 },
      answer: 1_234_567_890,
    };
    await guestPage(
      page,
      mount,
      {
        ...revealed,
        activity: wide,
        mine: { picks: [], values: [1_999_999_999], revision: 1 },
      },
      lang,
    );
    await page.addStyleTag({ content: `html { font-size: ${font} }` });
    await expect(id(page, IDS.said)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const part of [IDS.answer, IDS.said]) {
      const spill = await id(page, part).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(spill).toBeLessThanOrEqual(0);
    }
    expect(await cut(page)).toEqual([]);
  });
}

test('shows ten digits in the field at 320 px with text at 200 %', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const wide: PollActivity = {
    ...open,
    ask: { type: 'guess', lowest: 0, highest: 2_000_000_000 },
  };
  await guestPage(page, mount, { ...choosing, activity: wide });
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  await page.evaluate(() => document.fonts.ready);

  await field(page).fill('1234567890');

  await expect(send(page)).toBeEnabled();
  expect(await field(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

// Screenshots: the card alone, on a page tall enough for all of it.
async function shoot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(id(page, CARD.card)).toHaveScreenshot(name);
}

const tall = { width: 360, height: 1100 };

test('screenshot: guess input empty', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, choosing);
  await shoot(page, 'guess-input-empty.png');
});

test('screenshot: guess input wrong', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, choosing);
  await field(page).fill('5000');
  await expect(field(page)).toHaveAttribute('aria-invalid', 'true');
  await shoot(page, 'guess-input-wrong.png');
});

test('screenshot: guess input shown', async ({ mount, page }) => {
  await page.setViewportSize(tall);
  await guestPage(page, mount, revealed);
  await expect(id(page, IDS.said)).toContainText('further off');
  await shoot(page, 'guess-input-shown.png');
});
