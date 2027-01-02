import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../../AppRoutes';
import { deckPage, me } from '../../../test-support/fixtures/screens';
import { talk, talkList } from '../../../test-support/fixtures/talkResults';
import { settle } from '../../../test-support/gate';
import { expectNoSidewaysScroll, expectTouchSize, SMALL_PHONE } from '../../../test-support/phone';
import { stubApi } from '../../../test-support/stubApi';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { TalkView } from '../types';

const [newest, older] = talkList.talks;
// The rows of the first question's newest round: a second bar each while comparing.
const firstAnswers = talk.questions[0].rounds[talk.questions[0].rounds.length - 1].answers;
const firstRows = firstAnswers.kind === 'choices' ? firstAnswers.options.length : 0;
const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `${deckPath}/results`;
const route = { hooksConfig: { route: `/decks/${deckPage.id}/results?compare=${older.id}` } };

// The talk before: the first question as it was, the third in other words, and the rest not asked.
const olderTalk: TalkView = {
  ...talk,
  id: older.id,
  startedOn: older.startedOn,
  joined: older.joined,
  questions: [
    talk.questions[0],
    {
      ...talk.questions[1],
      rounds: talk.questions[1].rounds.map((round) => ({ ...round, question: 'Put otherwise' })),
    },
  ],
};

async function serve(page: Page) {
  await stubApi(page, {
    '/api/me': { json: me },
    [deckPath]: { json: { ...deckPage, slides: [] } },
    [listPath]: { json: talkList },
    [`${listPath}/${newest.id}`]: { json: talk },
    [`${listPath}/${older.id}`]: { json: olderTalk },
  });
}

test('Compare_WhenATalkIsPicked_ShouldNameBothAndSayWhatCannotBeCompared', async ({
  mount,
  page,
}) => {
  await serve(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.compareLegend)).toHaveText(
    `${newest.startedOn}${older.startedOn}The last round of each talk`,
  );
  const cards = page.getByTestId(IDS.card);
  await expect(cards.nth(1).getByTestId(IDS.compareNote)).toHaveText('Changed between the talks');
  await expect(cards.nth(0).getByTestId(IDS.compareNote)).toHaveCount(0);
  await expect(cards.nth(0).getByTestId(IDS.barOther)).toHaveCount(firstRows);
  await expect(cards.nth(1).getByTestId(IDS.barOther)).toHaveCount(0);
  await expect(cards.nth(2).getByTestId(IDS.compareNote)).toHaveText(
    `Not asked on ${older.startedOn}`,
  );

  await page.getByTestId(IDS.compare).selectOption('');
  await expect(page.getByTestId(IDS.compareLegend)).toHaveCount(0);
  await expect(page.getByTestId(IDS.compareNote)).toHaveCount(0);
});

test.describe('on a small phone', () => {
  test.use(SMALL_PHONE);

  test('Compare_WhenTheOtherTalkFails_ShouldKeepThePageAndOfferAnotherTry', async ({
    mount,
    page,
  }) => {
    await serve(page);
    let fails = true;
    await page.route(`**${listPath}/${older.id}`, (request) =>
      fails ? request.fulfill({ status: 500 }) : request.fulfill({ json: olderTalk }),
    );
    await mount(<AppRoutes />, route);

    const problem = page.getByTestId(IDS.compareProblem);
    await expect(problem.getByRole('alert')).toHaveText("Couldn't load the results.");
    await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
    await expect(page.getByTestId(IDS.compareNote)).toHaveCount(0);
    await expect(page.getByTestId(IDS.compareLegend)).toHaveCount(0);
    await expectTouchSize(page.getByTestId(IDS.compareRetry));
    await expectNoSidewaysScroll(page);

    fails = false;
    await page.getByTestId(IDS.compareRetry).click();

    await expect(problem).toHaveCount(0);
    await expect(page.getByTestId(IDS.compareLegend)).toBeFocused();
    await expect(page.getByTestId(IDS.compareNote).first()).toBeVisible();
  });
});

test('Compare_WhenTheChosenTalkIsReadAgain_ShouldNotReadTheOtherTalkAgain', async ({
  mount,
  page,
}) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  await serve(page);
  let reads = 0;
  // Running, and one more has joined by the second read.
  await page.route(`**${listPath}/${newest.id}`, (request) =>
    request.fulfill({ json: { ...talk, live: true, joined: talk.joined + reads++ } }),
  );
  let others = 0;
  await page.route(`**${listPath}/${older.id}`, (request) => {
    others += 1;
    return request.fulfill({ json: olderTalk });
  });
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(IDS.compareNote).first()).toBeVisible();
  await expect(page.getByTestId(IDS.factJoined)).toHaveText(`${talk.joined} joined`);
  expect(others).toBe(1);

  await page.clock.runFor(10_000);

  await expect(page.getByTestId(IDS.factJoined)).toHaveText(`${talk.joined + 1} joined`);
  // Time for a request the new answer could have set off.
  await page.clock.resume();
  await settle(page);
  expect(others).toBe(1);
});

for (const width of [360, 720]) {
  test(`screenshot: comparing at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId(IDS.compareNote).first()).toBeVisible();
    await expect(page.getByTestId(IDS.compareLegend)).toHaveScreenshot(
      `compare-legend-${width}.png`,
    );
  });

  test(`screenshot: comparing that failed at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await serve(page);
    await page.route(`**${listPath}/${older.id}`, (request) => request.fulfill({ status: 500 }));
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId(IDS.compareProblem)).toHaveScreenshot(
      `compare-problem-${width}.png`,
    );
  });
}
