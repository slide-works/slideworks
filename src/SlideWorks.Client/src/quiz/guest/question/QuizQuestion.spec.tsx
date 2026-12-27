import { test, expect } from '@playwright/experimental-ct-react';
import type { ComponentFixtures } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { GUEST_TEST_IDS } from '../../../guest/testIds';
import type { GuestPollView, PollActivity } from '../../../polls/types';
import { guestView } from '../../../test-support/fixtures/guestStates';
import {
  quizActivity,
  quizAnswer,
  quizGuestView,
  type QuizSample,
} from '../../../test-support/fixtures/quizStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import { GUEST_CLOCK_TEST_IDS } from '../../../time/testIds';
import { QUIZ_NAME_TEST_IDS } from '../name/testIds';
import { QUIZ_CARD_TEST_IDS } from '../testIds';
import { QuizQuestionSheet, type QuizQuestionSheetCard } from './QuizQuestionSheet';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = ComponentFixtures['mount'];

// A guest's page on one of quiz.json's moments, the quiz on screen and their own part as that moment has it.
async function phone(
  page: Page,
  mount: Mount,
  sample: QuizSample,
  {
    activity = quizActivity(sample),
    view = quizGuestView(sample),
    holdRead = false,
  }: { activity?: PollActivity; view?: GuestPollView; holdRead?: boolean } = {},
) {
  const join = guestView('live');
  const hub = await stubDeckHub(page, { audience: { state: join.state } });
  await stubApi(page, { '/api/join/482913': { json: join } });
  const api = await stubPollApi(page, { view: { ...view, activity } });
  if (holdRead) api.queueGet({ hold: true });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
  hub.pushActivity(activity);
  await expect(page.getByTestId(IDS.root)).toBeVisible();

  // The room moves on: the next moment reaches the phone, and its reads answer with it.
  const move = (
    next: QuizSample,
    nextActivity = quizActivity(next),
    nextView = quizGuestView(next),
  ) => {
    api.setView({ ...nextView, activity: nextActivity });
    hub.pushActivity(nextActivity);
  };
  const goOffline = async () => {
    // The rejoin is refused, which holds the phone in reconnecting until the slow retry.
    hub.refuseAudience('too_many_attempts');
    hub.drop();
    await expect(page.getByTestId(GUEST_TEST_IDS.chip)).toHaveText('Offline');
  };
  return { hub, api, move, goOffline };
}

const at = (page: Page, id: string) => page.getByTestId(id);
const answer = (page: Page, position: number) => page.getByTestId(IDS.answer(position));
const row = (page: Page) => page.getByTestId(QUIZ_CARD_TEST_IDS.card);
const accepted = (pick: number, elapsedMs = 3000) => ({
  json: { picks: [pick], revision: 1, elapsedMs },
});

const QUESTION = 'A deploy has just broken the site. What should you do first?';
const SIXTY = [
  'Find out who wrote the change and ask them what they planned',
  'Roll the deploy back now and look into the cause afterwards.',
  'Write a fix, have it reviewed and ship it forward right away',
  'Watch the graphs for a while to see if it settles on its own',
];

// The whole of a card with four answers, none of them taken or marked.
async function untouched(page: Page) {
  await expect(at(page, IDS.answers).getByRole('button')).toHaveCount(4);
  await expect(at(page, IDS.you)).toHaveCount(0);
  await expect(at(page, IDS.correct)).toHaveCount(0);
  await expect(at(page, IDS.verdict)).toHaveCount(0);
}

test('shows a waiting question with who starts it, and offers a change of name', async ({
  mount,
  page,
}) => {
  await phone(page, mount, 'waiting');

  await expect(row(page)).toHaveAttribute('data-row', 'waiting');
  await expect(at(page, IDS.kicker)).toHaveText('Quiz · Pick one');
  await expect(at(page, IDS.heading)).toHaveText(quizActivity('waiting').question);
  await expect(at(page, IDS.willStart)).toHaveText('Sam Rivera will start the clock.');
  await expect(at(page, IDS.answers)).toHaveCount(0);
  await expect(at(page, GUEST_CLOCK_TEST_IDS.clock)).toHaveCount(0);

  await at(page, IDS.change).click();

  await expect(at(page, QUIZ_NAME_TEST_IDS.root)).toBeAttached();
});

test('counts down while getting ready, with no answer until the server sends them', async ({
  mount,
  page,
}) => {
  const { move } = await phone(page, mount, 'ready');

  await expect(row(page)).toHaveAttribute('data-row', 'ready');
  await expect(at(page, IDS.getReady)).toHaveText('Get ready');
  await expect(at(page, IDS.count)).toHaveText(/^[123]$/);
  await expect(at(page, IDS.count)).toHaveText('1', { timeout: 5000 });
  await expect(at(page, IDS.answers)).toHaveCount(0);

  move('open');

  await expect(at(page, IDS.answers).getByRole('button')).toHaveCount(4);
  await expect(at(page, IDS.count)).toHaveCount(0);
});

test('shows an open question with its clock, its lettered answers and what a tap does', async ({
  mount,
  page,
}) => {
  await phone(page, mount, 'open');

  await expect(row(page)).toHaveAttribute('data-row', 'open');
  await expect(at(page, GUEST_CLOCK_TEST_IDS.seconds)).toHaveText(/^\d+ s$/);
  await expect(answer(page, 1)).toHaveText('BRoll it back');
  await expect(answer(page, 1)).toHaveAccessibleName('B: Roll it back');
  await expect(at(page, IDS.firstTap)).toHaveText('Your first tap counts. Sam Rivera can see it.');
  await untouched(page);
  for (const position of [0, 1, 2, 3]) {
    await expect(answer(page, position)).toBeEnabled();
    expect((await answer(page, position).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test('says in accuracy that time only splits ties', async ({ mount, page }) => {
  await phone(page, mount, 'openAccuracy');

  await expect(at(page, IDS.firstTap)).toHaveText(
    'Your first tap counts. Sam Rivera can see it. Time only splits ties.',
  );
});

test('gives a true-or-false question the reader’s words', async ({ mount, page }) => {
  await phone(page, mount, 'openRenamed');

  await expect(at(page, IDS.kicker)).toHaveText('Quiz · True or false');
  await expect(at(page, IDS.answers).getByRole('button')).toHaveText(['ATrue', 'BFalse']);
  // Points from the question before are read, and none of them is on this card.
  await expect(at(page, IDS.verdict)).toHaveCount(0);
});

test('locks the first tap', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'open');
  api.queueAnswer({ ...accepted(1), hold: true });

  await answer(page, 1).click();

  await expect(row(page)).toHaveAttribute('data-row', 'sending');
  await expect(at(page, IDS.sending)).toHaveText('Sending…');
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, 1)).toContainText('You');
  for (const position of [0, 1, 2, 3]) await expect(answer(page, position)).toBeDisabled();

  await answer(page, 2).click({ force: true });
  await answer(page, 1).click({ force: true });
  await api.release();

  await expect(row(page)).toHaveAttribute('data-row', 'sent');
  await expect(at(page, IDS.sent)).toHaveText('✓ Answer sent');
  await expect(at(page, IDS.after)).toHaveText('after 3.0 s');
  await expect(answer(page, 2)).toHaveAttribute('aria-pressed', 'false');
  expect(api.answers).toEqual([{ round: quizActivity('open').round, picks: [1], revision: 0 }]);
});

test('takes the server’s first answer', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'open');
  api.queueAnswer(accepted(2, 2500));

  await answer(page, 0).click();

  await expect(answer(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, 0)).toHaveAttribute('aria-pressed', 'false');
  await expect(at(page, IDS.after)).toHaveText('after 2.5 s');
});

test('shows the stored answer after a reload', async ({ mount, page }) => {
  await phone(page, mount, 'openSent');

  await expect(row(page)).toHaveAttribute('data-row', 'sent');
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, 0)).toBeDisabled();
  await expect(at(page, IDS.after)).toHaveText('after 3.0 s');
});

test('undoes a tap that did not send', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'open');
  api.queueAnswer({ status: 429, json: { error: 'too_many_attempts' } });
  api.queueAnswer(accepted(2));

  await answer(page, 1).click();

  await expect(row(page)).toHaveAttribute('data-row', 'failed');
  await expect(at(page, IDS.failed)).toHaveText('That didn’t send. Tap again.');
  await untouched(page);
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await expect(answer(page, 2)).toBeEnabled();

  await answer(page, 2).click();

  await expect(row(page)).toHaveAttribute('data-row', 'sent');
  await expect(answer(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(at(page, IDS.failed)).toHaveCount(0);
});

test('keeps a tap made offline and sends it once back', async ({ mount, page }) => {
  test.setTimeout(45_000);
  const { hub, api, goOffline } = await phone(page, mount, 'open');
  await goOffline();

  await expect(row(page)).toHaveAttribute('data-row', 'offline');
  await expect(at(page, IDS.offline)).toHaveText(
    'You’re offline. Your answer counts only if it arrives before time runs out.',
  );
  await expect(answer(page, 1)).toBeEnabled();

  api.queueAnswer(accepted(1));
  await answer(page, 1).click();

  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, 0)).toBeDisabled();
  expect(api.answers).toEqual([]);
  hub.refuseAudience(undefined);

  await expect(row(page)).toHaveAttribute('data-row', 'sent', { timeout: 30_000 });
  expect(api.answers).toHaveLength(1);
});

test('sends again a tap that was out when the phone went offline', async ({ mount, page }) => {
  test.setTimeout(45_000);
  const { hub, api, goOffline } = await phone(page, mount, 'open');
  api.queueAnswer({ hold: true, networkDown: true });
  await answer(page, 1).click();
  await expect(row(page)).toHaveAttribute('data-row', 'sending');

  await goOffline();

  await expect(row(page)).toHaveAttribute('data-row', 'offline');
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
  api.queueAnswer(accepted(1));
  hub.refuseAudience(undefined);

  await expect(row(page)).toHaveAttribute('data-row', 'sent', { timeout: 30_000 });
  await api.release();
  await expect(row(page)).toHaveAttribute('data-row', 'sent');
});

test('keeps a sent answer while offline', async ({ mount, page }) => {
  const { goOffline } = await phone(page, mount, 'openSent');
  await expect(row(page)).toHaveAttribute('data-row', 'sent');

  await goOffline();

  await expect(row(page)).toHaveAttribute('data-row', 'sent');
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
});

test('locks an answered question that closed', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'openSent');
  await expect(row(page)).toHaveAttribute('data-row', 'sent');

  move('closedAnswered');

  await expect(row(page)).toHaveAttribute('data-row', 'closedAnswered');
  await expect(at(page, IDS.closed)).toHaveText(
    'Question closed. Sam Rivera will show the answer.',
  );
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');
  await expect(answer(page, 0)).toBeDisabled();
  await expect(at(page, GUEST_CLOCK_TEST_IDS.clock)).toHaveCount(0);
  await expect(at(page, IDS.correct)).toHaveCount(0);
});

test('tells a late answer from no answer', async ({ mount, page }) => {
  const { api, move } = await phone(page, mount, 'open');
  api.queueAnswer({ status: 409, json: quizAnswer().late, hold: true });
  await answer(page, 1).click();
  // The question closes while the tap is on its way.
  move('closedNotAnswered');
  await api.release();

  await expect(row(page)).toHaveAttribute('data-row', 'late');
  await expect(at(page, IDS.late)).toHaveText(
    'Your answer arrived after time ran out, so it doesn’t count.',
  );
  await expect(at(page, IDS.closed)).toHaveCount(0);
  await untouched(page);
  await expect(answer(page, 0)).toBeDisabled();
});

test('says that no answer was sent once a question closes without one', async ({ mount, page }) => {
  await phone(page, mount, 'closedNotAnswered');

  await expect(at(page, IDS.closed)).toHaveText('Question closed. You didn’t send an answer.');
  await expect(at(page, IDS.late)).toHaveCount(0);
  await untouched(page);
  await expect(answer(page, 0)).toBeDisabled();
});

test('claims nothing about an answer on a closed question before the phone knows', async ({
  mount,
  page,
}) => {
  const { api } = await phone(page, mount, 'closedAnswered', { holdRead: true });

  await expect(row(page)).toHaveAttribute('data-row', 'unknown');
  await expect(at(page, IDS.closed)).toHaveText('Question closed');
  await untouched(page);

  await api.release();

  await expect(row(page)).toHaveAttribute('data-row', 'closedAnswered');
});

test('says nothing about right or wrong before the answer is shown', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'openSent');
  await expect(row(page)).toHaveAttribute('data-row', 'sent');

  for (const sample of ['openSent', 'closedAnswered'] as const) {
    move(sample);
    await expect(row(page)).toHaveAttribute(
      'data-row',
      sample === 'openSent' ? 'sent' : 'closedAnswered',
    );
    const html = await at(page, IDS.answers).innerHTML();
    expect(html).toContain('aria-pressed="true"');
    expect(html).not.toMatch(/correct|right|miss|sw-good|sw-warn|sw-bad/i);
    await expect(at(page, IDS.verdict)).toHaveCount(0);
    await expect(at(page, IDS.announce)).not.toHaveText(/got it|not this time|points/i);
  }
});

const SHOWN = [
  ['shownRight', 'You got it. +850 points. You’re 3rd of 38.', { you: 1, correct: 1 }],
  ['shownWrong', 'Not this time. You’re 31st of 38.', { you: 2, correct: 1 }],
  ['shownNoAnswer', 'No answer, so no points. You’re 31st of 38.', { you: null, correct: 1 }],
] as const;

for (const [sample, words, marked] of SHOWN) {
  test(`shows the answer and the verdict of ${sample}`, async ({ mount, page }) => {
    await phone(page, mount, sample);

    await expect(row(page)).toHaveAttribute('data-row', 'shown');
    await expect(at(page, IDS.verdict)).toHaveText(words);
    await expect(answer(page, marked.correct)).toContainText('Correct');
    await expect(at(page, IDS.correct)).toHaveCount(1);
    if (marked.you === null) await expect(at(page, IDS.you)).toHaveCount(0);
    else await expect(answer(page, marked.you)).toContainText('You');
    await expect(answer(page, 0)).toBeDisabled();
  });
}

// A short phone's card scrolls: what became of the tap stays in view under the answers, with nothing over it.
for (const sample of ['openSent', 'shownRight', 'shownWrong'] as const) {
  test(`keeps the foot of ${sample} in view on a short phone`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await phone(page, mount, sample, {
      activity: quizActivity(sample, { question: QUESTION, options: SIXTY }),
    });
    const told = at(page, sample === 'openSent' ? IDS.sent : IDS.verdict);
    await expect(told).toBeInViewport({ ratio: 1 });

    const uncovered = await told.evaluate((node) => {
      const { left, top, bottom, width } = node.getBoundingClientRect();
      return [top + 2, bottom - 2].map((y) =>
        node.contains(document.elementFromPoint(left + Math.min(width, 40), y)),
      );
    });
    expect(uncovered).toEqual([true, true]);
  });
}

test('says right without points when the server gives none', async ({ mount, page }) => {
  const view = quizGuestView('shownRight');
  await phone(page, mount, 'shownRight', {
    view: { ...view, quiz: { ...view.quiz!, gained: null } },
  });

  await expect(at(page, IDS.verdict)).toHaveText('You got it.');
});

test('says right or wrong with no place when the server gives none', async ({ mount, page }) => {
  const view = quizGuestView('shownWrong');
  await phone(page, mount, 'shownWrong', {
    view: { ...view, quiz: { ...view.quiz!, gained: null, place: null, points: null } },
  });

  await expect(at(page, IDS.verdict)).toHaveText('Not this time. The answer was “Roll it back”.');
});

// While nobody has a point everyone shares first, so no verdict names a place.
for (const [sample, words] of [
  ['shownRight', 'You got it.'],
  ['shownWrong', 'Not this time. The answer was “Roll it back”.'],
  ['shownNoAnswer', 'The answer was “Roll it back”.'],
] as const) {
  test(`leaves the place out of ${sample} while the best score is 0`, async ({ mount, page }) => {
    const view = quizGuestView(sample);
    await phone(page, mount, sample, {
      view: { ...view, quiz: { ...view.quiz!, gained: 0, points: 0, place: 1 } },
    });

    await expect(at(page, IDS.verdict)).toHaveText(words);
  });
}

test('gives someone with no points their place once others have some', async ({ mount, page }) => {
  const view = quizGuestView('shownWrong');
  await phone(page, mount, 'shownWrong', {
    view: { ...view, quiz: { ...view.quiz!, gained: 0, points: 0, place: 31 } },
  });

  await expect(at(page, IDS.verdict)).toHaveText('Not this time. You’re 31st of 38.');
});

test('forgets the old answer when a question is played again', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'openSent');
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'true');

  const again = quizActivity('open', { round: '0b7c6a52-1f0e-4f43-9d3a-5a1c2e8b7d99', number: 2 });
  move('open', again);

  await expect(row(page)).toHaveAttribute('data-row', 'open');
  await untouched(page);
  await expect(answer(page, 1)).toHaveAttribute('aria-pressed', 'false');
  await expect(answer(page, 1)).toBeEnabled();
});

test('can be answered with the keyboard alone, keeping the focus', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'open');
  api.queueAnswer(accepted(1));
  await answer(page, 0).focus();

  await page.keyboard.press('Tab');
  await expect(answer(page, 1)).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(row(page)).toHaveAttribute('data-row', 'sent');
  await expect(answer(page, 1)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  expect(api.answers).toHaveLength(1);
});

// Four answers of 60 characters under two lines of question don't fit a short phone's card: the foot says so.
const long = quizActivity('open', { question: QUESTION, options: SIXTY });

for (const [width, height] of [
  [390, 664],
  [360, 640],
] as const) {
  test(`keeps the clock and an answer in view at ${width}x${height} and says there are more`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height });
    expect(SIXTY.map((text) => text.length)).toEqual([60, 60, 60, 60]);
    await phone(page, mount, 'open', { activity: long });

    await expect(at(page, GUEST_CLOCK_TEST_IDS.seconds)).toBeInViewport({ ratio: 1 });
    await expect(answer(page, 0)).toBeInViewport({ ratio: 1 });
    const first = (await answer(page, 0).boundingBox())!;
    const foot = (await at(page, IDS.foot).boundingBox())!;
    expect(first.y + first.height).toBeLessThanOrEqual(foot.y);
    await expect(at(page, IDS.more)).toBeVisible();
    await expect(at(page, IDS.more)).toHaveAttribute('aria-hidden', 'true');

    await answer(page, 3).scrollIntoViewIfNeeded();
    await at(page, QUIZ_CARD_TEST_IDS.scroll).evaluate((box) => (box.scrollTop = box.scrollHeight));

    await expect(at(page, IDS.more)).toHaveCount(0);
    await expect(answer(page, 3)).toBeInViewport({ ratio: 1 });
  });
}

test('lets a tap on the arrow’s fade reach the answer under it', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  const { api } = await phone(page, mount, 'open', { activity: long });
  const fade = (await at(page, IDS.more).boundingBox())!;
  const third = (await answer(page, 2).boundingBox())!;
  // A point of the third answer that the fade lies over.
  const y =
    (Math.max(fade.y, third.y) + Math.min(fade.y + fade.height, third.y + third.height)) / 2;
  expect(y).toBeGreaterThan(fade.y);
  expect(y).toBeLessThan(third.y + third.height);
  api.queueAnswer(accepted(2));

  await page.mouse.click(fade.x + fade.width / 2, y);

  await expect(answer(page, 2)).toHaveAttribute('aria-pressed', 'true');
});

test('shows no arrow when every answer is in view', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await phone(page, mount, 'open');

  await expect(answer(page, 3)).toBeInViewport({ ratio: 1 });
  await expect(at(page, IDS.foot)).toBeVisible();
  await expect(at(page, IDS.more)).toHaveCount(0);
});

for (const [size, position] of [
  [16, 'sticky'],
  [20, 'static'],
] as const) {
  test(`has a ${position} foot at 360x640 with ${size} px browser text`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    const session = await page.context().newCDPSession(page);
    const textSize = (standard: number) =>
      session.send('Page.setFontSizes', { fontSizes: { standard } });
    await textSize(size);
    // The setting outlives the test in this browser, so it is put back whatever happens.
    try {
      await phone(page, mount, 'open', { activity: long });

      await expect(at(page, IDS.foot)).toHaveCSS('position', position);
      await expect(at(page, IDS.more)).toHaveCount(position === 'sticky' ? 1 : 0);
    } finally {
      await textSize(16);
    }
  });
}

test('moves the focus to the question when the focused button goes', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'waiting');
  await at(page, IDS.change).focus();
  await expect(at(page, IDS.change)).toBeFocused();

  move('ready');

  await expect(at(page, IDS.change)).toHaveCount(0);
  await expect(at(page, IDS.heading)).toBeFocused();
});

test('puts the sideways hint off on every screen of a question', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { move } = await phone(page, mount, 'waiting');
  const hint = at(page, GUEST_TEST_IDS.portraitHint);
  for (const sample of ['waiting', 'ready', 'open', 'closedNotAnswered', 'shownRight'] as const) {
    move(sample);
    await expect(row(page)).toHaveAttribute(
      'data-row',
      sample === 'open' ? 'open' : sample === 'shownRight' ? 'shown' : sample,
    );
    await expect(hint).toBeAttached();
    await expect(hint).toBeHidden();
  }

  move('boardUp');

  await expect(hint).toBeVisible();
});

// Every change to the announce region from here on, emptying left out.
async function listen(page: Page) {
  await at(page, IDS.announce).evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => {
      if (region.textContent) said.push(region.textContent);
    }).observe(region, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { said: string[] }).said);
}

test('says when it opens, that the answer counted, that it closed and the verdict', async ({
  mount,
  page,
}) => {
  const { move, api } = await phone(page, mount, 'ready');
  const said = await listen(page);
  const opened = 'Your first tap counts. Sam Rivera can see it.';
  const closed = 'Question closed. Sam Rivera will show the answer.';
  const verdict = 'You got it. +850 points. You’re 3rd of 38.';

  move('open');
  await expect(at(page, IDS.announce)).toHaveText(opened);
  api.queueAnswer(accepted(1));
  await answer(page, 1).click();
  await expect(at(page, IDS.announce)).toHaveText('Answer sent');
  move('closedAnswered');
  await expect(at(page, IDS.announce)).toHaveText(closed);
  move('shownRight');
  await expect(at(page, IDS.announce)).toHaveText(verdict, { timeout: 10_000 });

  const reads = api.gets;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(() => api.gets).toBeGreaterThan(reads);
  expect(await said()).toEqual([opened, 'Answer sent', closed, verdict]);
});

test('says that a question closed without an answer', async ({ mount, page }) => {
  await phone(page, mount, 'closedNotAnswered');

  await expect(at(page, IDS.announce)).toHaveText('Question closed. You didn’t send an answer.');
});

test('leaves a failed and a late answer to their own alerts', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'open');
  await expect(at(page, IDS.announce)).not.toHaveText('');
  api.queueAnswer({ status: 429, json: { error: 'too_many_attempts' } });
  await answer(page, 1).click();
  await expect(at(page, IDS.failed)).toHaveAttribute('role', 'alert');
  await expect(at(page, IDS.announce)).toHaveText('');

  api.queueAnswer({ status: 409, json: quizAnswer().late });
  await answer(page, 1).click();

  await expect(at(page, IDS.late)).toHaveAttribute('role', 'alert');
  await expect(at(page, IDS.announce)).toHaveText('');
});

test('does not read the verdict again after a board', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'shownRight');
  await expect(at(page, IDS.announce)).toHaveText('You got it. +850 points. You’re 3rd of 38.');
  move('boardUp');
  await expect(at(page, IDS.root)).toHaveCount(0);

  move('shownRight');

  await expect(at(page, IDS.verdict)).toBeVisible();
  await expect(at(page, IDS.announce)).toHaveText('');
});

// The sheet: every state, with the clock and the countdown held still.
const HELD = 1e12;

function sheet(scoring: 'speed' | 'accuracy'): QuizQuestionSheetCard[] {
  const card = (
    sample: QuizSample,
    state: QuizQuestionSheetCard['row'],
    more: Partial<QuizQuestionSheetCard> = {},
  ): QuizQuestionSheetCard => {
    const { clock, quiz, ...rest } = quizActivity(sample);
    return {
      row: state,
      presenter: 'Sam',
      tap: null,
      refusal: null,
      standing: quizGuestView(sample).quiz!,
      activity: {
        ...rest,
        ...(clock && { clock: { ...clock, receivedAt: HELD } }),
        quiz: { ...quiz!, scoring, receivedAt: HELD },
      },
      ...more,
    };
  };
  const tap = (send: 'sending' | 'offline' | 'sent' | 'failed' | 'late') => ({
    round: quizActivity('open').round!,
    pick: 1,
    send,
    elapsedMs: send === 'sent' ? 3000 : null,
  });
  return [
    card('waiting', 'waiting'),
    card('ready', 'ready'),
    card('open', 'open'),
    card('open', 'sending', { tap: tap('sending') }),
    card('openSent', 'sent', { tap: tap('sent') }),
    card('open', 'offline', { tap: tap('offline') }),
    card('open', 'failed', { tap: tap('failed') }),
    card('closedAnswered', 'closedAnswered', { tap: tap('sent') }),
    card('closedNotAnswered', 'closedNotAnswered'),
    card('closedNotAnswered', 'late', { tap: tap('late') }),
    card('closedNotAnswered', 'unknown', { standing: null }),
    card('shownRight', 'shown'),
    card('shownWrong', 'shown'),
    card('shownNoAnswer', 'shown'),
  ];
}

// The card's width on a phone this wide.
const PHONES = [
  [360, 328],
  [320, 288],
] as const;

for (const lang of ['de', 'th'] as const) {
  for (const scoring of ['speed', 'accuracy'] as const) {
    for (const [phoneWidth, width] of PHONES) {
      test(`screenshot: quiz question ${lang} ${scoring} ${phoneWidth}`, async ({
        mount,
        page,
      }) => {
        // Tall enough for the whole sheet, so no foot sticks to the window's edge.
        await page.setViewportSize({ width: 4 * width + 60, height: 2200 });
        const component = await mount(<QuizQuestionSheet cards={sheet(scoring)} width={width} />, {
          hooksConfig: { lang },
        });
        await expect(component.getByTestId(IDS.root)).toHaveCount(14);
        await expect(component).toHaveScreenshot(
          `quiz-question-${lang}-${scoring}-${phoneWidth}.png`,
        );
      });
    }
  }

  for (const textSize of ['100%', '200%']) {
    test(`fits every state at 320 px in ${lang} at ${textSize} text`, async ({ mount, page }) => {
      await page.setViewportSize({ width: 1300, height: 900 });
      const component = await mount(<QuizQuestionSheet cards={sheet('accuracy')} width={288} />, {
        hooksConfig: { lang },
      });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), textSize);
      await expect(component.getByTestId(IDS.root)).toHaveCount(14);
      const spilling = await component.evaluate((sheetNode) =>
        [...sheetNode.querySelectorAll<HTMLElement>('article, article *')]
          .filter((el) => !el.classList.contains('sr-only') && el.clientWidth > 0)
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${el.dataset.testid ?? el.tagName}: ${el.textContent}`),
      );
      expect(spilling).toEqual([]);
    });
  }
}
