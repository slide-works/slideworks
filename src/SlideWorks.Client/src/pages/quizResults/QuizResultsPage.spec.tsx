import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import resultsJson from '@contracts/screens/quiz-results.json' with { type: 'json' };
import type { DeckPageView } from '../../api/types';
import type { QuizResults, QuizResultsList } from '../../quiz/types';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { settle } from '../../test-support/gate';
import { stubApi } from '../../test-support/stubApi';
import { QUIZ_RESULTS_TEST_IDS as IDS } from './testIds';

const list = resultsJson.list as QuizResultsList;
const run = resultsJson.run as QuizResults;
const [newest, older] = list.sessions;
const deckPath = `/api/decks/${deckPage.id}`;
const resultsPath = `${deckPath}/quiz-results`;
const route = { hooksConfig: { route: `/decks/${deckPage.id}/quiz-results` } };
const deckRoute = { hooksConfig: { route: `/decks/${deckPage.id}` } };

const quizDeck: DeckPageView = {
  ...deckPage,
  slides: deckPage.slides.map((slide, i) =>
    i === 1 ? { ...slide, layout: 'quiz' } : slide,
  ) as DeckPageView['slides'],
};

// Twenty questions and this many people, the second with a long name in Arabic.
function big(people: number): QuizResults {
  return {
    ...run,
    scoring: 'accuracy',
    questions: Array.from({ length: 20 }, (_, i) => ({
      ...run.questions[0],
      number: i + 1,
      question: `${i + 1}. ${run.questions[0].question}`,
    })),
    people: Array.from({ length: people }, (_, i) => ({
      name: i === 1 ? 'عبدالرحمن بن يوسف الأنصاري' : `Player ${i + 1}`,
      place: i + 1,
      points: 20000 - i * 1000,
      timeMs: 60000,
      answers: Array.from({ length: 20 }, (_, q) =>
        q === 19
          ? { pick: null, right: false, elapsedMs: null }
          : { pick: q % 2, right: q % 2 === 1, elapsedMs: 3000 },
      ),
    })),
  };
}

// Answers each GET for what it asks (SW-1430): the list, the run asked for, and 404 for any other run.
async function serve(page: Page, runs: Record<string, QuizResults>, sessions = list) {
  await stubApi(page, { '/api/me': { json: me }, [resultsPath]: { json: sessions } });
  await page.route(`**${resultsPath}/*`, (call) => {
    const asked = new URL(call.request().url()).pathname.split('/').pop() ?? '';
    return asked in runs
      ? call.fulfill({ json: runs[asked] })
      : call.fulfill({ status: 404, json: { error: 'Quiz results not found' } });
  });
}

test('shows who picked what', async ({ mount, page }) => {
  const earlier = { ...run, playedOn: older.playedOn, people: [run.people[1]] };
  await serve(page, { [newest.run]: run, [older.run]: earlier });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.title)).toHaveText(newest.title);
  await expect(page.getByTestId(IDS.subline)).toHaveText(`${newest.playedOn} · 3 people`);
  await expect(page.getByTestId(IDS.question)).toHaveCount(3);
  await expect(page.getByTestId(IDS.question).first()).toContainText(
    'Q1What do you do first when a deploy breaks the site?✓ Right answer: B · Roll it back',
  );
  await expect(page.getByTestId(IDS.name)).toHaveText(run.people.map((person) => person.name));
  await expect(page.getByTestId(IDS.points)).toHaveText(['2,550', '1,700', '850']);
  await expect(page.getByTestId(IDS.time)).toHaveCount(0);
  const second = page.getByTestId(IDS.person).nth(1).getByTestId(IDS.answer);
  await expect(second).toHaveText([
    'B ✓ rightRoll it back3.0 s',
    'No answer',
    'B ✓ rightWhoever is on call3.0 s',
  ]);
  const region = page.getByRole('region', { name: 'Who picked what' });
  await expect(region).toHaveAttribute('tabindex', '0');
  await expect(page.getByRole('table', { name: 'Who picked what' })).toBeVisible();
  await page.getByTestId(IDS.talk).selectOption(older.run);

  await expect(page.getByTestId(IDS.subline)).toHaveText(`${older.playedOn} · 1 person`);
  await expect(page.getByTestId(IDS.person)).toHaveCount(1);
});

test('keeps the names in view with twenty questions', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await serve(page, { [newest.run]: big(250) });
  await mount(<AppRoutes />, route);
  const rows = page.getByTestId(IDS.person);
  await expect(rows).toHaveCount(100);
  // The cell, not the name in it: the width of the place before the name moves when the web font arrives.
  const name = page.getByTestId(IDS.person).nth(1).locator('th');
  const before = (await name.boundingBox())!;
  const lastQuestion = page.getByTestId(IDS.question).nth(19);
  await expect(lastQuestion).not.toBeInViewport();

  await lastQuestion.scrollIntoViewIfNeeded();

  await expect(lastQuestion).toBeInViewport();
  await expect(name).toBeInViewport();
  expect((await name.boundingBox())!.x).toBeCloseTo(before.x, 0);
  await expect(page.getByTestId(IDS.time).first()).toHaveText('60.0 s');

  await expect(page.getByTestId(IDS.range)).toHaveText('1–100 of 250');
  const next = page.getByTestId(IDS.next);
  // Above the table, so a new page is read from its top.
  expect((await next.boundingBox())!.y).toBeLessThan(
    (await page.getByTestId(IDS.table).boundingBox())!.y,
  );
  await next.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.range)).toHaveText('201–250 of 250');
  await expect(rows).toHaveCount(50);
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await expect(next).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(IDS.range)).toHaveText('201–250 of 250');
});

test('keeps the names under the header after a scroll', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1000, height: 500 });
  await serve(page, { [newest.run]: big(40) });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(IDS.person)).toHaveCount(40);
  const name = page.getByTestId(IDS.name).nth(10);
  // The name's row is brought to the very top, where the header is.
  await name.evaluate((cell) => window.scrollBy(0, cell.getBoundingClientRect().top - 10));
  const box = (await name.boundingBox())!;
  expect(box.y).toBeLessThan(20);

  const onTop = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x, y)?.closest('header') !== null,
    [box.x + 5, box.y + 5],
  );

  expect(onTop).toBe(true);
});

test('says when no quiz has been played', async ({ mount, page }) => {
  await serve(page, {}, { sessions: [] });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.empty)).toHaveText('No quiz in this deck has been played yet.');
  await expect(page.getByTestId(IDS.talk)).toHaveCount(0);
  await expect(page.getByTestId(IDS.table)).toHaveCount(0);
});

test('says when nobody played', async ({ mount, page }) => {
  await serve(page, { [newest.run]: { ...run, people: [] } }, { sessions: [newest] });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.nobody)).toHaveText('Nobody played this time.');
  await expect(page.getByTestId(IDS.talk)).toHaveCount(0);
  await expect(page.getByTestId(IDS.table)).toHaveCount(0);
});

test('shows the refusal to someone who cannot present', async ({ mount, page }) => {
  const error = 'Only a person who can present the deck can run its poll';
  await stubApi(page, {
    '/api/me': { json: me },
    [resultsPath]: { status: 403, json: { error } },
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.failed)).toHaveText(error);
  await expect(page.getByTestId(IDS.table)).toHaveCount(0);
});

test('links the deck page to a result', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: quizDeck },
    [resultsPath]: { json: list },
  });
  await mount(<AppRoutes />, deckRoute);

  await expect(page.getByTestId(IDS.link)).toHaveAttribute(
    'href',
    `/decks/${deckPage.id}/quiz-results`,
  );
});

test('has no link without a result', async ({ mount, page }) => {
  let asked = 0;
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: quizDeck } });
  await page.route(`**${resultsPath}`, (call) => {
    asked += 1;
    return call.fulfill({ json: { sessions: [] } });
  });
  await mount(<AppRoutes />, deckRoute);

  await expect(page.getByTestId('deck-title')).toBeVisible();
  await expect.poll(() => asked).toBeGreaterThan(0);
  await expect(page.getByTestId(IDS.link)).toHaveCount(0);
});

test('asks nothing about results on a deck without a quiz', async ({ mount, page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(new URL(request.url()).pathname));
  await stubApi(page, { '/api/me': { json: me }, [deckPath]: { json: deckPage } });
  await mount(<AppRoutes />, deckRoute);
  await expect(page.getByTestId('deck-thumb')).toHaveCount(3);
  await settle(page);

  expect(asked).toContain(deckPath);
  expect(asked).not.toContain(resultsPath);
});

test('screenshot: the results of three questions', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await serve(page, { [newest.run]: run });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(IDS.person)).toHaveCount(3);

  await expect(page).toHaveScreenshot('quiz-results-3.png');
});

test('screenshot: the results of twenty questions', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await serve(page, { [newest.run]: big(8) });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(IDS.person)).toHaveCount(8);

  await expect(page).toHaveScreenshot('quiz-results-20.png');
});
