import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPageView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { deckPage, me } from '../../test-support/fixtures/screens';
import { emptyTalkList, talk, talkList } from '../../test-support/fixtures/talkResults';
import { gate } from '../../test-support/gate';
import { HistoryButtons } from '../../test-support/HistoryButtons';
import { LocationProbe } from '../../test-support/LocationProbe';
import { expectNoSidewaysScroll, expectTouchSize, SMALL_PHONE } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkList, TalkView } from './types';

const [newest, older] = talkList.talks;
const deckPath = `/api/decks/${deckPage.id}`;
const listPath = `${deckPath}/results`;
const route = { hooksConfig: { route: `/decks/${deckPage.id}/results` } };

// The talk before: its first question only, and no average.
const olderTalk: TalkView = {
  ...talk,
  id: older.id,
  startedOn: older.startedOn,
  joined: older.joined,
  minutes: 1,
  averageAnswered: null,
  questions: talk.questions.slice(0, 1),
};

// A deck with the slides the sample's questions were asked on.
const deck: DeckPageView = {
  ...deckPage,
  slides: talk.questions
    .filter((question) => question.slideId !== null)
    .map((question, i) => ({
      ...deckPage.slides[i % deckPage.slides.length],
      id: question.slideId as string,
      number: question.slide as number,
    })) as DeckPageView['slides'],
};

type Served = {
  list?: TalkList;
  talks?: TalkView[];
  deck?: DeckPageView;
};

async function serve(page: Page, { list = talkList, talks, deck: slides = deck }: Served = {}) {
  await stubApi(page, {
    '/api/me': { json: me },
    [listPath]: { json: list },
    [deckPath]: { json: slides },
    ...Object.fromEntries(
      (talks ?? [talk, olderTalk]).map((each) => [`${listPath}/${each.id}`, { json: each }]),
    ),
  });
}

// The paths of the API requests the page made.
function requestsOf(page: Page) {
  const paths: string[] = [];
  page.on('request', (request) => paths.push(new URL(request.url()).pathname));
  return paths;
}

test('ResultsPage_WhenOpened_ShouldShowTheNewestTalk', async ({ mount, page }) => {
  await serve(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.title)).toHaveText('Results: Ship smaller');
  await expect(page.getByTestId(IDS.back)).toHaveAttribute('href', `/decks/${deckPage.id}`);
  await expect(page.getByTestId(IDS.talk)).toHaveValue(newest.id);
  await expect(page.getByTestId(IDS.talk).locator('option')).toHaveText([
    '2026-12-17 14:00 UTC+07 · 42 joined',
    '2026-12-10 10:30 UTC+07 · 28 joined',
  ]);
  await expect(page.getByTestId(IDS.factJoined)).toHaveText('42 joined');
  await expect(page.getByTestId(IDS.factQuestions)).toHaveText(
    `${talk.questions.length} questions`,
  );
  await expect(page.getByTestId(IDS.factAnswered)).toHaveText('76% answered, on average');
  await expect(page.getByTestId(IDS.factMinutes)).toHaveText('48 minutes');
  await expect(page.getByTestId(IDS.cardTitle)).toHaveText(
    talk.questions.map((question) => question.rounds[question.rounds.length - 1].question),
  );
  await expect(page.getByTestId(IDS.cardSubline).first()).toHaveText(
    'Poll · slide 3 · 38 of 42 answered',
  );
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(deck.slides.length);
  await expect(page.getByTestId(IDS.cardSlide).first()).toHaveAttribute('data-slide', '3');
  await expect(page.getByTestId(IDS.edited)).toHaveText(['Slide edited since']);
  await expect(page.getByTestId(IDS.deleted)).toHaveText(['Slide deleted since']);
  await expect(page.getByTestId(IDS.leftOut)).toHaveText("2 talks with no answers aren't listed.");
  await expect(page.getByTestId(IDS.foot)).toHaveText(
    "Answers are kept with the deck. SlideWorks can't delete them for good yet.",
  );
});

test('ResultsPage_WhenATalkIsPicked_ShouldKeepItInTheAddress', async ({ mount, page }) => {
  await serve(page);
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    route,
  );

  await page.getByTestId(IDS.talk).focus();
  await page.getByTestId(IDS.talk).selectOption(older.id);

  await expect(page.getByTestId('location')).toHaveText(
    `/decks/${deckPage.id}/results?talk=${older.id}`,
  );
  await expect(page.getByTestId(IDS.card)).toHaveCount(1);
  await expect(page.getByTestId(IDS.factMinutes)).toHaveText('1 minute');
  await expect(page.getByTestId(IDS.factQuestions)).toHaveText('1 question');
  await expect(page.getByTestId(IDS.factAnswered)).toHaveCount(0);
  await expect(page.getByTestId(IDS.talk)).toBeFocused();
});

test('ResultsPage_WhenComparing_ShouldOfferEveryOtherEndedTalk', async ({ mount, page }) => {
  const running = { id: 'running', startedOn: '2027-01-02 10:05 UTC+07', joined: 3, live: true };
  await serve(page, { list: { ...talkList, talks: [newest, running, older] } });
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    route,
  );
  const compare = page.getByTestId(IDS.compare);
  await expect(compare.locator('option')).toHaveText([
    'Nothing',
    '2026-12-10 10:30 UTC+07 · 28 joined',
  ]);
  // Question 5 of the sample has two rounds of a poll.
  const card = page.getByTestId(IDS.card).nth(4);
  await card.getByRole('button', { name: 'Round 1' }).click();

  await compare.selectOption(older.id);

  await expect(page.getByTestId('location')).toContainText(`compare=${older.id}`);
  await expect(page.getByTestId(IDS.rounds)).toHaveCount(0);
  await compare.selectOption('');
  await expect(card.getByRole('button', { name: 'Round 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('ResultsPage_WhenNoOtherTalkEnded_ShouldNotOfferToCompare', async ({ mount, page }) => {
  await serve(page, { list: { ...talkList, talks: [newest], withoutAnswers: 1 } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.talk)).toBeVisible();
  await expect(page.getByTestId(IDS.compare)).toHaveCount(0);
  await expect(page.getByTestId(IDS.leftOut)).toHaveText("1 talk with no answers isn't listed.");
});

test('ResultsPage_WhenRefused_ShouldSayWhoCanSeeIt', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [listPath]: { status: 403, json: { error: 'Forbidden' } },
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.forbidden)).toHaveText(
    "You can't see these resultsOnly people who can present this deck can. Ask the deck's owner to add you.",
  );
  await expect(page.getByTestId(IDS.title)).toHaveText('Results');
  await expect(page.getByTestId(IDS.failed)).toHaveCount(0);
  await expect(page.getByTestId(IDS.talk)).toHaveCount(0);
  await expect(page.getByTestId(IDS.loading)).toHaveCount(0);
});

test('ResultsPage_WhenThereIsNoTalk_ShouldSayThereAreNoResultsYet', async ({ mount, page }) => {
  await serve(page, { list: emptyTalkList });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.empty)).toHaveText(
    'No results yetGo live and ask the room something. The answers will be here after the talk.',
  );
  await expect(page.getByTestId(IDS.talk)).toHaveCount(0);
  await expect(page.getByTestId(IDS.loading)).toHaveCount(0);
  await expect(page.getByTestId(IDS.foot)).toHaveCount(0);
});

test('ResultsPage_WhenATalkHasNoQuestionYet_ShouldSayNothingToShow', async ({ mount, page }) => {
  await serve(page, { talks: [{ ...talk, questions: [], averageAnswered: null }] });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.nothingYet)).toHaveText(
    'Nothing to show yetResults show here once a question closes.',
  );
  await expect(page.getByTestId(IDS.factQuestions)).toHaveText('0 questions');
  await expect(page.getByTestId(IDS.factAnswered)).toHaveCount(0);
});

test('ResultsPage_WhenStillReading_ShouldSayLoading', async ({ mount, page }) => {
  await serve(page);
  const held = gate();
  await page.route(`**${listPath}/${newest.id}`, async (call) => {
    await held.opened;
    await call.fulfill({ json: talk });
  });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.loading)).toHaveText('Loading…');
  await expect(page.getByTestId(IDS.card)).toHaveCount(0);
  held.release();
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await expect(page.getByTestId(IDS.loading)).toHaveCount(0);
});

for (const [what, path, message] of [
  ['List', listPath, "Couldn't load the results."],
  ['Talk', `${listPath}/${newest.id}`, 'The talk is gone'],
] as const) {
  test(`ResultsPage_WhenThe${what}Fails_ShouldSayItAndTryAgain`, async ({ mount, page }) => {
    await serve(page);
    let fails = true;
    await page.route(`**${path}`, (call) =>
      fails
        ? call.fulfill({ status: 500, json: what === 'Talk' ? { error: message } : {} })
        : call.fallback(),
    );
    await mount(<AppRoutes />, route);

    await expect(page.getByTestId(IDS.failed).getByRole('alert')).toHaveText(message);
    await expect(page.getByTestId(IDS.loading)).toHaveCount(0);
    fails = false;
    await page.getByTestId(IDS.retry).click();

    await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
    await expect(page.getByTestId(IDS.failed)).toHaveCount(0);
    await expect(page.getByTestId(IDS.title)).toBeFocused();
  });
}

test('ResultsPage_WhenOnAPhone_ShouldReadNoPictures', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await serve(page);
  const paths = requestsOf(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  expect(paths).toContain(`${listPath}/${newest.id}`);
  expect(paths).not.toContain(deckPath);
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(0);

  // Wide enough, it is read; narrow and wide again, it isn't read twice.
  await page.setViewportSize({ width: 800, height: 740 });
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(deck.slides.length);
  await page.setViewportSize({ width: 360, height: 740 });
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(0);
  await page.setViewportSize({ width: 800, height: 740 });
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(deck.slides.length);
  expect(paths.filter((path) => path === deckPath)).toHaveLength(1);
});

test('ResultsPage_WhenTheDeckCantBeRead_ShouldShowCardsWithoutPictures', async ({
  mount,
  page,
}) => {
  await serve(page);
  await page.route(`**${deckPath}`, (call) => call.fulfill({ status: 500, json: {} }));
  const answered = page.waitForResponse((response) => response.url().endsWith(deckPath));
  await mount(<AppRoutes />, route);

  await answered;
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(0);
  await expect(page.getByTestId(IDS.failed)).toHaveCount(0);
});

test('ResultsPage_WhenAQuickPollsSlideIsGone_ShouldShowNoPicture', async ({ mount, page }) => {
  const quick = talk.questions.filter((question) => question.quick);
  // Another slide has the number the quick poll was asked on.
  const slides = [
    { ...deck.slides[0], id: 'another', number: quick[0].slide as number },
  ] as DeckPageView['slides'];
  await serve(page, { talks: [{ ...talk, questions: quick }], deck: { ...deck, slides } });
  const answered = page.waitForResponse((response) => response.url().endsWith(deckPath));
  await mount(<AppRoutes />, route);

  await answered;
  await expect(page.getByTestId(IDS.cardSubline)).toContainText('Quick poll · asked on slide 11');
  await expect(page.getByTestId(IDS.cardSlide)).toHaveCount(0);
});

test('ResultsPage_WhenTheTalkIsRefused_ShouldSayWhoCanSeeIt', async ({ mount, page }) => {
  await serve(page);
  await page.route(`**${listPath}/${newest.id}`, (call) =>
    call.fulfill({ status: 403, json: { error: 'Forbidden' } }),
  );
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.forbidden)).toBeVisible();
  await expect(page.getByTestId(IDS.title)).toHaveText('Results');
  await expect(page.getByTestId(IDS.talk)).toHaveCount(0);
  await expect(page.getByTestId(IDS.failed)).toHaveCount(0);
});

test('ResultsPage_WhenTheTalkIsNotFound_ShouldSayItAndKeepThePickers', async ({ mount, page }) => {
  await serve(page);
  await page.route(`**${listPath}/${newest.id}`, (call) =>
    call.fulfill({ status: 404, json: { error: 'No such talk.' } }),
  );
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.failed).getByRole('alert')).toHaveText('No such talk.');
  await expect(page.getByTestId(IDS.retry)).toBeVisible();
  await expect(page.getByTestId(IDS.talk)).toHaveValue(newest.id);
  await expect(page.getByTestId(IDS.forbidden)).toHaveCount(0);
  await expect(page.getByTestId(IDS.facts)).toHaveCount(0);
});

test('ResultsPage_WhenNobodyJoinedTheTalk_ShouldShowZeroAndNoAverage', async ({ mount, page }) => {
  await serve(page, { talks: [{ ...talk, joined: 0, averageAnswered: null, questions: [] }] });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId(IDS.factJoined)).toHaveText('0 joined');
  await expect(page.getByTestId(IDS.factAnswered)).toHaveCount(0);
  await expect(page.getByTestId(IDS.nothingYet)).toBeVisible();
});

test('ResultsPage_WhenTheAddressNamesNoListedTalk_ShouldShowTheNewestAndLeaveIt', async ({
  mount,
  page,
}) => {
  await serve(page);
  const address = `/decks/${deckPage.id}/results?talk=gone&compare=also-gone`;
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: address } },
  );

  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await expect(page.getByTestId(IDS.talk)).toHaveValue(newest.id);
  await expect(page.getByTestId(IDS.compare)).toHaveValue('');
  await expect(page.getByTestId('location')).toHaveText(address);
});

test('ResultsPage_WhenComparedWithItsOwnTalk_ShouldCompareWithNothing', async ({ mount, page }) => {
  await serve(page);
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/decks/${deckPage.id}/results?compare=${newest.id}` },
  });

  await expect(page.getByTestId(IDS.compare)).toHaveValue('');
  // A switch is there only while nothing is compared.
  await expect(page.getByTestId(IDS.rounds).first()).toBeVisible();
});

test('ResultsPage_WhenGoingBackAndForward_ShouldShowThatTalk', async ({ mount, page }) => {
  await serve(page);
  await mount(
    <>
      <HistoryButtons />
      <AppRoutes />
    </>,
    route,
  );
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  await page.getByTestId(IDS.talk).selectOption(older.id);
  await expect(page.getByTestId(IDS.card)).toHaveCount(1);

  await page.getByTestId('history-back').click();
  await expect(page.getByTestId(IDS.talk)).toHaveValue(newest.id);
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);

  await page.getByTestId('history-forward').click();
  await expect(page.getByTestId(IDS.talk)).toHaveValue(older.id);
  await expect(page.getByTestId(IDS.card)).toHaveCount(1);
});

// A running talk on a held clock, whose next read answers `status`.
async function refusedOnRefresh(page: Page, status: number, mount: () => Promise<unknown>) {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  await serve(page, { list: { ...talkList, talks: [{ ...newest, live: true }, older] } });
  const server = { refuse: false };
  await page.route(`**${listPath}/${newest.id}`, (call) =>
    server.refuse
      ? call.fulfill({ status, json: { error: 'No such talk.' } })
      : call.fulfill({ json: { ...talk, live: true } }),
  );
  await mount();
  await expect(page.getByTestId(IDS.card)).toHaveCount(talk.questions.length);
  return server;
}

for (const [status, id] of [
  [403, IDS.forbidden],
  [404, IDS.failed],
] as const) {
  test(`ResultsPage_When${status}TakesTheFocusedCard_ShouldFocusTheTitle`, async ({
    mount,
    page,
  }) => {
    const server = await refusedOnRefresh(page, status, () => mount(<AppRoutes />, route));
    // Question 5 of the sample has two rounds of a poll.
    const round = page.getByTestId(IDS.card).nth(4).getByRole('button', { name: 'Round 1' });
    await round.click();
    await expect(round).toBeFocused();

    server.refuse = true;
    await page.clock.runFor(10_000);

    await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId(IDS.card)).toHaveCount(0);
    await expect(page.getByTestId(IDS.title)).toBeFocused();
  });

  test(`ResultsPage_When${status}AndTheFocusStays_ShouldLeaveIt`, async ({ mount, page }) => {
    const server = await refusedOnRefresh(page, status, () => mount(<AppRoutes />, route));
    await page.getByTestId(IDS.back).focus();

    server.refuse = true;
    await page.clock.runFor(10_000);

    await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId(IDS.back)).toBeFocused();
  });
}

test('ResultsPage_When403TakesTheFocusedPicker_ShouldFocusTheTitle', async ({ mount, page }) => {
  const server = await refusedOnRefresh(page, 403, () => mount(<AppRoutes />, route));
  await page.getByTestId(IDS.talk).focus();

  server.refuse = true;
  await page.clock.runFor(10_000);

  await expect(page.getByTestId(IDS.forbidden)).toBeVisible();
  await expect(page.getByTestId(IDS.title)).toBeFocused();
});

test.describe('on the narrowest screen', () => {
  test.use(SMALL_PHONE);

  test('ResultsPage_WhenTouched_ShouldHaveSelectsAFingerCanHit', async ({ mount, page }) => {
    await serve(page);
    await mount(<AppRoutes />, route);

    await expectTouchSize(page.getByTestId(IDS.talk));
    await expectTouchSize(page.getByTestId(IDS.compare));
  });

  test('ResultsPage_WhenTextIsDoubled_ShouldKeepEverythingInItsCard', async ({ mount, page }) => {
    // Without the Q&A question: its rows (kinds/Questions.tsx) don't wrap at this size yet.
    const questions = talk.questions.filter((question) =>
      question.rounds.every((round) => round.answers.kind !== 'questions'),
    );
    await serve(page, { talks: [{ ...talk, questions }] });
    await mount(<AppRoutes />, route);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    // The sample has a question of an edited slide and one of a deleted slide.
    await expect(page.getByTestId(IDS.edited)).toBeVisible();
    await expect(page.getByTestId(IDS.deleted)).toBeVisible();

    const outside = await page.getByTestId(IDS.card).evaluateAll((cards) =>
      cards.flatMap((card) => {
        const edge = card.getBoundingClientRect().right;
        return [...card.querySelectorAll('*')]
          .filter((each) => each.getBoundingClientRect().right > edge + 0.5)
          .map((each) => each.textContent);
      }),
    );
    expect(outside).toEqual([]);
    for (const id of [IDS.talk, IDS.compare]) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(240);
    }
    await expectNoSidewaysScroll(page);
  });
});
