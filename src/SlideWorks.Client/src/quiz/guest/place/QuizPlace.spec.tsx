import { test, expect } from '@playwright/experimental-ct-react';
import type { ComponentFixtures } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { GUEST_TEST_IDS } from '../../../guest/testIds';
import { guestView } from '../../../test-support/fixtures/guestStates';
import {
  quizActivity,
  quizGuestView,
  type QuizSample,
} from '../../../test-support/fixtures/quizStates';
import { stubApi } from '../../../test-support/stubApi';
import { stubDeckHub } from '../../../test-support/stubDeckHub';
import { stubPollApi } from '../../../test-support/stubPollApi';
import type { QuizGuest, QuizScoring } from '../../types';
import { QUIZ_NAME_TEST_IDS } from '../name/testIds';
import { QUIZ_QUESTION_TEST_IDS } from '../question/testIds';
import { QUIZ_CARD_TEST_IDS } from '../testIds';
import { QuizPlaceSheet, type QuizPlaceSheetCard } from './QuizPlaceSheet';
import { QUIZ_PLACE_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 360, height: 740 } });

type Mount = ComponentFixtures['mount'];

// One of quiz.json's moments with the guest's own part changed.
function viewWith(sample: QuizSample, part: Partial<QuizGuest> = {}) {
  const view = quizGuestView(sample);
  return { ...view, quiz: { ...view.quiz!, ...part } };
}

// A guest's page on one of quiz.json's moments, the quiz on screen and their own part as that moment has it.
async function phone(
  page: Page,
  mount: Mount,
  sample: QuizSample,
  { part, holdRead = false }: { part?: Partial<QuizGuest>; holdRead?: boolean } = {},
) {
  const join = guestView('live');
  const activity = quizActivity(sample);
  const hub = await stubDeckHub(page, { audience: { state: join.state } });
  await stubApi(page, { '/api/join/482913': { json: join } });
  const api = await stubPollApi(page, { view: { ...viewWith(sample, part), activity } });
  if (holdRead) api.queueGet({ hold: true });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();
  hub.pushActivity(activity);
  await expect(page.getByTestId(IDS.root)).toBeVisible();

  // The room moves on: the next moment reaches the phone, and its reads answer with it.
  // `number` tells one board from the next, which is what has the phone read again.
  const move = (next: QuizSample, nextPart?: Partial<QuizGuest>, number?: number) => {
    const nextActivity = quizActivity(next, number === undefined ? {} : { number });
    api.setView({ ...viewWith(next, nextPart), activity: nextActivity });
    hub.pushActivity(nextActivity);
  };
  return { hub, api, move };
}

const at = (page: Page, id: string) => page.getByTestId(id);
const row = (page: Page) => page.getByTestId(QUIZ_CARD_TEST_IDS.card);

// Keeps everything the live region says from here on. Returns how to read it.
async function listen(page: Page) {
  await at(page, IDS.announce).evaluate((node) => {
    const heard: string[] = [];
    (window as unknown as { heard: string[] }).heard = heard;
    new MutationObserver(() => {
      if (node.textContent) heard.push(node.textContent);
    }).observe(node, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
}

test('shows my place, points and move', async ({ mount, page }) => {
  await phone(page, mount, 'boardUp');

  await expect(row(page)).toHaveAttribute('data-row', 'board');
  await expect(at(page, IDS.kicker)).toHaveText('Leaderboard');
  await expect(at(page, IDS.name)).toHaveText('Ploy');
  await expect(at(page, IDS.place)).toHaveText('4th');
  await expect(at(page, IDS.points)).toHaveText('of 38 · 1,500 points');
  await expect(at(page, IDS.moved)).toHaveText('Up 14 since the last question');
  await expect(at(page, IDS.announce)).toHaveText('4th of 38 · 1,500 points');
  await expect(at(page, IDS.time)).toHaveCount(0);
  await expect(at(page, IDS.right)).toHaveCount(0);
  await expect(at(page, IDS.waiting)).toHaveCount(0);
});

test('says a move down, no move, and nothing after the first question', async ({ mount, page }) => {
  test.setTimeout(45_000);
  const { move } = await phone(page, mount, 'boardDown');
  await expect(at(page, IDS.moved)).toHaveText('Down 10 since the last question');

  move('boardSame', undefined, 11);
  await expect(at(page, IDS.moved)).toHaveText('Same place as before', { timeout: 10_000 });

  move('boardAfterFirst', undefined, 12);
  await expect(at(page, IDS.place)).toHaveText('3rd', { timeout: 10_000 });
  await expect(at(page, IDS.moved)).toHaveCount(0);
});

test('adds the total time on an accuracy leaderboard', async ({ mount, page }) => {
  await phone(page, mount, 'boardAccuracy');

  await expect(at(page, IDS.time)).toHaveText('10.0 s');
});

test('keeps my place until the last reveal', async ({ mount, page }) => {
  test.setTimeout(60_000);
  // A read that says more than it may: the card still draws none of it.
  const early = { points: 1500, place: 4, moved: 0, right: 2, timeMs: 13000, gained: 0 };
  const { api, move } = await phone(page, mount, 'winnersRevealingNone', { part: early });
  // The place was read, so there is one to leave out.
  await expect.poll(() => api.gets).toBeGreaterThan(0);
  const heard = await listen(page);

  for (const sample of [
    'winnersRevealingNone',
    'winnersRevealingThird',
    'winnersRevealingSecond',
  ] as const) {
    if (sample !== 'winnersRevealingNone') move(sample, early);
    await expect(row(page)).toHaveAttribute('data-row', 'revealing');
    await expect(at(page, IDS.lookUp)).toHaveText('Look up');
    await expect(at(page, IDS.revealing)).toHaveText(
      'Sam Rivera is revealing the winners. Your place shows here straight after.',
    );
    await expect(at(page, IDS.place)).toHaveCount(0);
    await expect(at(page, IDS.points)).toHaveCount(0);
    await expect(at(page, IDS.announce)).toHaveText('');
    await expect(row(page)).not.toContainText(/4th|1,500/);
  }

  move('winnersDone');

  await expect(at(page, IDS.place)).toHaveText('4th', { timeout: 10_000 });
  await expect(at(page, IDS.kicker)).toHaveText('Final result');
  await expect(at(page, IDS.points)).toHaveText('of 38 · 1,500 points');
  await expect(at(page, IDS.right)).toHaveText('2 of 3 right');
  await expect(at(page, IDS.won)).toHaveCount(0);
  await expect(at(page, IDS.moved)).toHaveCount(0);
  await expect(at(page, IDS.lookUp)).toHaveCount(0);
  // Nothing was said while the winners were revealed.
  await expect.poll(heard).toEqual(['4th of 38 · 1,500 points']);
});

test('tells the winner', async ({ mount, page }) => {
  await phone(page, mount, 'winnersFirst');

  await expect(at(page, IDS.place)).toHaveText('1st');
  await expect(at(page, IDS.won)).toHaveText('You won. Take a bow.');
  await expect(at(page, IDS.right)).toHaveText('3 of 3 right');
  await expect(at(page, IDS.announce)).toHaveText('1st of 38 · 2,550 points You won. Take a bow.');
});

test('adds the time to the right answers of a final result in accuracy', async ({
  mount,
  page,
}) => {
  await phone(page, mount, 'winnersDoneAccuracy');

  await expect(at(page, IDS.right)).toHaveText('2 of 3 right in 13.0 s');
});

test('says nobody scored, and names no place or winner', async ({ mount, page }) => {
  await phone(page, mount, 'winnersNobodyScored');

  await expect(at(page, IDS.nobody)).toHaveText('Nobody scored this time');
  await expect(at(page, IDS.name)).toHaveText('Ploy');
  await expect(at(page, IDS.announce)).toHaveText('Nobody scored this time');
  await expect(at(page, IDS.place)).toHaveCount(0);
  await expect(at(page, IDS.points)).toHaveCount(0);
  await expect(at(page, IDS.won)).toHaveCount(0);
});

test('says nobody scored in accuracy, whatever the time taken', async ({ mount, page }) => {
  await phone(page, mount, 'boardAccuracy', {
    part: { points: 0, place: 1, moved: 0, right: 0, timeMs: 38_000 },
  });

  await expect(at(page, IDS.nobody)).toHaveText('Nobody scored this time');
  await expect(at(page, IDS.place)).toHaveCount(0);
  await expect(at(page, IDS.time)).toHaveCount(0);
});

test('gives a late joiner with no points their place', async ({ mount, page }) => {
  await phone(page, mount, 'boardUp', { part: { points: 0, place: 30, moved: null } });

  await expect(at(page, IDS.place)).toHaveText('30th');
  await expect(at(page, IDS.points)).toHaveText('of 38 · 0 points');
  await expect(at(page, IDS.nobody)).toHaveCount(0);
});

test('counts one player, and a place past a thousand', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'boardUp', { part: { of: 1, place: 1 } });
  await expect(at(page, IDS.points)).toHaveText('of 1 · 1,500 points');

  move('boardSame', { of: 1500, place: 1204 }, 11);

  await expect(at(page, IDS.place)).toHaveText('1,204th', { timeout: 10_000 });
  await expect(at(page, IDS.points)).toHaveText('of 1,500 · 1,700 points');
});

test('waits quietly until the place arrives, and reads it out once', async ({ mount, page }) => {
  const { api } = await phone(page, mount, 'boardUp', { holdRead: true });

  await expect(at(page, IDS.waiting)).toHaveText('Loading');
  await expect(at(page, IDS.place)).toHaveCount(0);
  await expect(at(page, IDS.points)).toHaveCount(0);
  await expect(at(page, IDS.announce)).toHaveText('');
  await expect(row(page)).not.toContainText(/\d/);

  const heard = await listen(page);
  await api.release();

  await expect(at(page, IDS.place)).toHaveText('4th');
  await expect(at(page, IDS.announce)).toHaveText('4th of 38 · 1,500 points');
  await expect(at(page, IDS.waiting)).toHaveCount(0);
  expect(await heard()).toEqual(['4th of 38 · 1,500 points']);
});

test('reads out the next board too', async ({ mount, page }) => {
  const { move } = await phone(page, mount, 'boardUp');
  await expect(at(page, IDS.announce)).toHaveText('4th of 38 · 1,500 points');

  move('shownLast');
  await expect(at(page, IDS.root)).toHaveCount(0);
  // The same place and points after one more question, which adds to the time.
  move('boardUp', { timeMs: 30000 });

  await expect(at(page, IDS.announce)).toHaveText('4th of 38 · 1,500 points', { timeout: 10_000 });
});

test('offers a change of name', async ({ mount, page }) => {
  await phone(page, mount, 'boardUp');
  await expect(at(page, IDS.change)).toHaveText('Change my name');

  await at(page, IDS.change).click();

  await expect(at(page, QUIZ_NAME_TEST_IDS.root)).toBeAttached();
});

test('takes a corrected place without a wait line, and reads it out only when it changed', async ({
  mount,
  page,
}) => {
  test.setTimeout(60_000);
  const { api, move } = await phone(page, mount, 'winnersFirst');
  await expect(at(page, IDS.won)).toBeVisible();
  await expect(at(page, IDS.announce)).not.toHaveText('');
  const heard = await listen(page);

  // The answer key is corrected: the server pushes the same place again.
  move('winnersFirst', { place: 5, points: 1700 });

  await expect(at(page, IDS.place)).toHaveText('5th', { timeout: 15_000 });
  await expect(at(page, IDS.won)).toHaveCount(0);
  await expect(at(page, IDS.waiting)).toHaveCount(0);
  await expect.poll(heard).toEqual(['5th of 38 · 1,700 points']);

  // Another that leaves this guest where they are.
  const reads = api.gets;
  move('winnersFirst', { place: 5, points: 1700 });
  await expect.poll(() => api.gets, { timeout: 15_000 }).toBeGreaterThan(reads);
  await expect(at(page, IDS.place)).toHaveText('5th');
  expect(await heard()).toEqual(['5th of 38 · 1,700 points']);
});

test('does not read the place out again after a step back and on', async ({ mount, page }) => {
  test.setTimeout(45_000);
  const { move } = await phone(page, mount, 'winnersDone');
  await expect(at(page, IDS.announce)).toHaveText('4th of 38 · 1,500 points');
  const heard = await listen(page);

  move('winnersRevealingSecond');
  await expect(at(page, IDS.lookUp)).toBeVisible();
  await expect(at(page, IDS.announce)).toHaveText('');
  move('winnersDone');

  await expect(at(page, IDS.place)).toHaveText('4th', { timeout: 10_000 });
  await expect(at(page, IDS.announce)).toHaveText('');
  expect(await heard()).toEqual([]);
});

test('hands the focus to the question that takes the card from the button', async ({
  mount,
  page,
}) => {
  const { move } = await phone(page, mount, 'boardUp');
  await at(page, IDS.change).focus();
  await expect(at(page, IDS.change)).toBeFocused();

  move('waiting');

  await expect(at(page, QUIZ_QUESTION_TEST_IDS.heading)).toBeFocused();
});

for (const sample of ['boardUp', 'winnersDone'] as const) {
  test(`says why the place on ${sample} could not be read`, async ({ mount, page }) => {
    const join = guestView('live');
    const activity = quizActivity(sample);
    const hub = await stubDeckHub(page, { audience: { state: join.state } });
    await stubApi(page, { '/api/join/482913': { json: join } });
    const api = await stubPollApi(page, { view: { ...viewWith(sample), activity } });
    api.queueGet({ status: 400, json: { error: 'no_guest' } });
    await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
    await expect(page.getByTestId(GUEST_TEST_IDS.activityWaiting)).toBeVisible();

    hub.pushActivity(activity);

    await expect(at(page, QUIZ_CARD_TEST_IDS.refused)).toContainText('cookie');
    await expect(at(page, IDS.waiting)).toHaveCount(0);
  });
}

// Each state of one scoring, from quiz.json: the leaderboard, the reveal, a final place, the winner, the wait and nobody
// scored.
function sheet(scoring: QuizScoring, part: Partial<QuizGuest> = {}): QuizPlaceSheetCard[] {
  const accuracy = scoring === 'accuracy';
  const card = (
    state: QuizPlaceSheetCard['row'],
    sample: QuizSample,
    standing: QuizGuest | null = { ...quizGuestView(sample).quiz!, ...part },
  ): QuizPlaceSheetCard => ({
    row: state,
    quiz: { ...quizActivity(sample).quiz!, scoring },
    presenter: 'Sam Rivera',
    standing,
  });
  return [
    card('board', accuracy ? 'boardAccuracy' : 'boardUp'),
    card('revealing', 'winnersRevealingThird', null),
    card('final', accuracy ? 'winnersDoneAccuracy' : 'winnersDone'),
    card('final', 'winnersFirst'),
    card('board', 'boardUp', null),
    // In accuracy too, everyone is first while nobody has a point, however long they took.
    card('final', 'winnersNobodyScored', quizGuestView('winnersNobodyScored').quiz!),
  ];
}

for (const scoring of ['speed', 'accuracy'] as const) {
  test(`screenshot: quiz place ${scoring}`, async ({ mount, page }) => {
    await page.setViewportSize({ width: 960, height: 900 });
    const component = await mount(<QuizPlaceSheet cards={sheet(scoring)} width={288} />);
    await expect(component.getByTestId(IDS.root)).toHaveCount(6);
    await expect(component).toHaveScreenshot(`quiz-place-${scoring}.png`);
  });
}

for (const lang of ['de', 'th']) {
  for (const textSize of ['100%', '200%']) {
    test(`fits every state at 320 px in ${lang} at ${textSize} text`, async ({ mount, page }) => {
      await page.setViewportSize({ width: 960, height: 900 });
      // The widest places and counts.
      const cards = sheet('accuracy', { place: 1204, of: 1500 });
      const component = await mount(<QuizPlaceSheet cards={cards} width={288} />, {
        hooksConfig: { lang },
      });
      await page.evaluate((size) => (document.documentElement.style.fontSize = size), textSize);
      await expect(component.getByTestId(IDS.root)).toHaveCount(6);
      await expect(component.getByTestId(IDS.place)).toHaveCount(3);
      const spilling = await component.evaluate((sheetNode) =>
        [...sheetNode.querySelectorAll<HTMLElement>('article, article *')]
          .filter((el) => !el.classList.contains('sr-only') && el.clientWidth > 0)
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => `${el.dataset.testid ?? el.tagName}: ${el.textContent}`),
      );
      expect(spilling).toEqual([]);
      // The place keeps to one line: it isn't cut in two.
      const broken = await component.getByTestId(IDS.place).evaluateAll((places) =>
        places
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => el.clientHeight > parseFloat(getComputedStyle(el).fontSize) * 1.5)
          .map((el) => el.textContent),
      );
      expect(broken).toEqual([]);
    });
  }
}
