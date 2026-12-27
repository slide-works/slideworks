import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import type { AudienceCurrent } from '../../guest/audienceEvents';
import { guestView } from '../../test-support/fixtures/guestStates';
import { stubApi } from '../../test-support/stubApi';
import { stubDeckHub } from '../../test-support/stubDeckHub';
import { stubOpenResponses } from '../stubOpenResponses';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import type { GuestResponseView, WordCloudEvent } from '../types';
import { OpenAnswerCard } from './OpenAnswerCard';
import { WordCard } from './WordCard';

const QUESTION = 'One word for today?';
const ROUND = { phase: 'open', round: 'round_1', number: 1, revision: 4, revealed: true } as const;

const wordsView = (mineWords: string[]): GuestResponseView => ({
  ...ROUND,
  kind: 'word-cloud',
  question: QUESTION,
  guests: 2,
  mineWords,
});

const textView = (mineText: string): GuestResponseView => ({
  ...ROUND,
  kind: 'open-text',
  question: QUESTION,
  guests: 2,
  mineText,
});

const PROFANE = { status: 409, json: { error: 'profane', message: 'That word is not allowed.' } };
const STALE = { status: 409, json: { error: 'stale', message: 'Stale.' } };

const DRAFT: GuestResponseView = {
  phase: 'draft',
  number: 1,
  revision: 0,
  revealed: true,
  kind: 'word-cloud',
  question: QUESTION,
  guests: 0,
  mineWords: [],
};

type Reply = { status: number; json: unknown };

type Page = Parameters<typeof stubOpenResponses>[0];
type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];

// Holds the nth call to /api/join/482913/{path} until release, then answers it with reply or lets it through to the stub.
// A guest read with or without the language path prefix the phone adds (SW-883 K5).
const joinRoute = (path: string) => new RegExp(`/api/join/482913/${path}$`);

async function hold(page: Page, path: string, nth: number) {
  let reach = () => {};
  const reached = new Promise<void>((resolve) => (reach = resolve));
  let release: (reply?: Reply) => void = () => {};
  const released = new Promise<Reply | undefined>((resolve) => (release = resolve));
  let calls = 0;
  await page.route(joinRoute(path), async (route) => {
    calls += 1;
    if (calls !== nth) return route.fallback();
    reach();
    const reply = await released;
    return reply ? route.fulfill(reply) : route.fallback();
  });
  return { reached, release: (reply?: Reply) => release(reply) };
}

// Waits for a response's body and two frames after it, so whatever the hook does with it has rendered.
async function painted(page: Page, response: ReturnType<Page['waitForResponse']>) {
  await (await response).finished();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test('WordCard_WhenTheGetReturnsWords_ShouldShowThoseWords', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: wordsView(['Calm', 'Ready']) });
  await mount(<WordCard code="482913" slide={3} status="live" />);

  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm', 'Ready']);
  await expect(page.getByRole('textbox', { name: `${QUESTION} (word 1 of 3)` })).toBeVisible();
});

test('WordCard_WhenTheSubmitIsProfane_ShouldShowTheSentence', async ({ mount, page }) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  stub.reply(PROFANE);
  await mount(<WordCard code="482913" slide={3} status="live" />);
  const first = page.getByTestId(IDS.input).first();

  await first.fill('rude');
  await page.getByTestId(IDS.submit).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(
    'That word isn’t allowed here. Try a different one.',
  );
  await expect(first).toBeFocused();
  expect(stub.sends).toEqual([{ round: 'round_1', revision: 4, words: ['rude'] }]);
  await expect(page.getByTestId(IDS.mine)).toHaveCount(0);
});

test('WordCard_WhenRefused_ShouldShowItsSentenceNotTheCode', async ({ mount, page }) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  stub.reply(PROFANE);
  await mount(<WordCard code="482913" slide={3} status="live" />);

  await page.getByTestId(IDS.input).first().fill('rude');
  await page.getByTestId(IDS.submit).click();

  const error = page.getByTestId(IDS.error);
  await expect(error).toHaveText('That word isn’t allowed here. Try a different one.');
  await expect(error).not.toContainText('profane');
});

test('WordCard_WhenTheSubmitIsStale_ShouldReadTheViewAgain', async ({ mount, page }) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  stub.reply({ status: 409, json: { error: 'stale', message: 'Stale.' } });
  await mount(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);

  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(
    'The question moved on. Check it and send again.',
  );
  await expect.poll(() => stub.gets).toBe(2);
});

test('OpenAnswerCard_WhenTheGetReturnsText_ShouldShowThatText', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: textView('More demos please') });
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" />);

  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await expect(page.getByTestId(IDS.mine)).toHaveText('More demos please');
  await expect(page.getByRole('textbox', { name: `${QUESTION} (your answer)` })).toBeVisible();
});

test('OpenAnswerCard_WhenTheSubmitIsProfane_ShouldShowTheSentence', async ({ mount, page }) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: textView('') });
  stub.reply(PROFANE);
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" />);
  const box = page.getByTestId(IDS.input);

  await box.fill('rude answer');
  await page.getByTestId(IDS.submit).click();

  await expect(page.getByTestId(IDS.error)).toHaveText(
    'That word isn’t allowed here. Try a different one.',
  );
  await expect(box).toBeFocused();
  expect(stub.sends).toEqual([{ round: 'round_1', revision: 4, text: 'rude answer' }]);
  await expect(page.getByTestId(IDS.mine)).toHaveCount(0);
});

test('OpenAnswerCard_WhenTheSubmitIsStored_ShouldShowTheAnswer', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: textView('') });
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" />);
  const box = page.getByTestId(IDS.input);

  await box.fill('Ship it');
  await page.getByTestId(IDS.submit).click();

  await expect(page.getByTestId(IDS.mine)).toHaveText('Ship it');
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
});

test('WordCard_ShouldSayWhatToTypeAndSendOnlyOnceSomethingIs', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  await mount(<WordCard code="482913" slide={3} status="live" presenter="Sam" />);
  const card = page.getByTestId(IDS.wordCard);

  await expect(card).toContainText('Word cloud');
  await expect(card).toContainText('Up to 3 words, 25 characters each.');
  await expect(card).toContainText('Private: Sam can’t see who sent what');
  await expect(card.getByPlaceholder('Word 1')).toBeVisible();
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();
  await page.getByTestId(IDS.input).first().fill('Calm');
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
});

test('OpenAnswerCard_ShouldSayWhatToTypeAndSendOnlyOnceSomethingIs', async ({ mount, page }) => {
  await stubOpenResponses(page, { slide: 3, view: textView('') });
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" presenter="Sam" />);
  const card = page.getByTestId(IDS.answerCard);

  await expect(card).toContainText('Open question');
  await expect(card).toContainText('Up to 200 characters.');
  await expect(card.getByPlaceholder('Type your answer')).toBeVisible();
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();
  await page.getByTestId(IDS.input).fill('  ');
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();
  await page.getByTestId(IDS.input).fill('Ship it');
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
});

const view = guestView('live');

const on = (layout: 'word-cloud' | 'open-text'): AudienceCurrent =>
  ({ ...view.state.current!, layout, slots: { question: QUESTION } }) as AudienceCurrent;

const liveOn = (layout: 'word-cloud' | 'open-text') => ({
  ...view,
  state: { ...view.state, current: on(layout) },
});

test('Following_WhenTheLayoutIsWordCloud_ShouldMountTheCard', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn('word-cloud');
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  await stubOpenResponses(page, { slide: 3, view: wordsView(['Calm']) });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });

  await expect(page.getByTestId(IDS.wordCard)).toBeVisible();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);

  hub.pushWordCloud({
    ...ROUND,
    type: 'wordCloud',
    slide: 3,
    guests: 2,
    words: [
      { text: 'Calm', count: 2, hidden: false },
      { text: 'Tired', count: 1, hidden: false },
    ],
  });
  await expect(page.getByTestId(IDS.roomEntry)).toHaveText(['Calm', 'Tired']);
});

test('Following_WhenTheLayoutIsOpenText_ShouldMountTheCard', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn('open-text');
  await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  await stubOpenResponses(page, { slide: 3, view: textView('Ship it') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });

  await expect(page.getByTestId(IDS.answerCard)).toBeVisible();
  await expect(page.getByTestId(IDS.mine)).toHaveText('Ship it');
});

test('WordCard_WhenTheHubOpensADraftRound_ShouldSendForThatRoundAndCloseWithIt', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn('word-cloud');
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  const stub = await stubOpenResponses(page, { slide: 3, view: DRAFT });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();

  const open: WordCloudEvent = { ...ROUND, type: 'wordCloud', slide: 3, guests: 0, words: [] };
  hub.pushWordCloud({ ...open, revision: 1 });
  await page.getByTestId(IDS.input).first().fill('Calm');
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  expect(stub.sends).toEqual([{ round: 'round_1', revision: 1, words: ['Calm'] }]);

  await page.getByTestId(IDS.input).first().fill('Busy');
  hub.pushWordCloud({ ...open, phase: 'closed', revision: 2 });
  await expect(page.getByTestId(IDS.submit)).toHaveCount(0);
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
});

test('OpenAnswerCard_WhenTheHubStartsANewRound_ShouldClearTheAnswerAndSendForTheNewRound', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn('open-text');
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  const stub = await stubOpenResponses(page, { slide: 3, view: textView('Ship it') });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(IDS.mine)).toHaveText('Ship it');

  hub.pushOpenText({
    ...ROUND,
    type: 'openText',
    slide: 3,
    round: 'round_2',
    number: 2,
    revision: 0,
    guests: 0,
    answers: [],
  });
  await expect(page.getByTestId(IDS.mine)).toHaveCount(0);
  await page.getByTestId(IDS.input).fill('Again');
  await page.getByTestId(IDS.submit).click();

  await expect(page.getByTestId(IDS.mine)).toHaveText('Again');
  expect(stub.sends).toEqual([{ round: 'round_2', revision: 0, text: 'Again' }]);
});

test('WordCard_WhenTheHubOpensTheRoundDuringTheFirstRead_ShouldSendForTheOpenRound', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn('word-cloud');
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  const stub = await stubOpenResponses(page, { slide: 3, view: DRAFT });
  const first = await hold(page, 'slides/3/response', 1);
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await first.reached;

  hub.pushWordCloud({
    ...ROUND,
    type: 'wordCloud',
    slide: 3,
    revision: 1,
    guests: 1,
    words: [{ text: 'Ready', count: 1, hidden: false }],
  });
  await expect(page.getByTestId(IDS.roomEntry)).toHaveText(['Ready']);
  first.release();

  await page.getByTestId(IDS.input).first().fill('Calm');
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  expect(stub.sends).toEqual([{ round: 'round_1', revision: 1, words: ['Calm'] }]);
});

test('WordCard_WhenARefusalRereadAnswersAfterTheSlideChanged_ShouldKeepTheNewSlide', async ({
  mount,
  page,
}) => {
  const next = 'And one more?';
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  stub.reply(STALE);
  const reread = await hold(page, 'slides/3/response', 2);
  await page.route(joinRoute('slides/4/response'), (route) =>
    route.fulfill({ json: { ...wordsView([]), question: next } }),
  );
  const card = await mount(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await reread.reached;
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();

  await card.update(<WordCard code="482913" slide={4} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(next);
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  const answered = page.waitForResponse(joinRoute('slides/3/response'));
  reread.release();
  await painted(page, answered);

  await expect(page.getByTestId(IDS.question)).toHaveText(next);
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
});

test('WordCard_WhenARefusalRereadFailsAfterANewerReadSucceeded_ShouldKeepTheErrorCleared', async ({
  mount,
  page,
}) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  stub.reply(STALE);
  const reread = await hold(page, 'slides/3/response', 2);
  await page.route(joinRoute('slides/4/response'), (route) =>
    route.fulfill({ json: { ...wordsView([]), question: 'And one more?' } }),
  );
  const card = await mount(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await reread.reached;
  await expect(page.getByTestId(IDS.error)).toHaveText(
    'The question moved on. Check it and send again.',
  );
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();

  await card.update(<WordCard code="482913" slide={4} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText('And one more?');
  await card.update(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  const answered = page.waitForResponse(joinRoute('slides/3/response'));
  reread.release({ status: 500, json: { error: 'unavailable', message: 'Down.' } });
  await painted(page, answered);

  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
});

test('WordCard_WhenAnEarlierPutAnswersAfterANewerSendOnTheSameRound_ShouldKeepTheNewerWords', async ({
  mount,
  page,
}) => {
  const stub = await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  const put = await hold(page, 'slides/3/words', 1);
  await page.route(joinRoute('slides/4/response'), (route) =>
    route.fulfill({ json: { ...wordsView([]), question: 'And one more?' } }),
  );
  const card = await mount(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await put.reached;

  await card.update(<WordCard code="482913" slide={4} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText('And one more?');
  await card.update(<WordCard code="482913" slide={3} status="live" />);
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  await page.getByTestId(IDS.input).first().fill('Ready');
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Ready']);
  const answered = page.waitForResponse('**/api/join/482913/slides/3/words');
  put.release();
  await painted(page, answered);

  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Ready']);
  expect(stub.sends).toEqual([
    { round: 'round_1', revision: 4, words: ['Ready'] },
    { round: 'round_1', revision: 4, words: ['Calm'] },
  ]);
});

test('OpenAnswerCard_WhenTheGuestTypesDuringASend_ShouldKeepTheNewTextAndNotSayItIsSent', async ({
  mount,
  page,
}) => {
  await stubOpenResponses(page, { slide: 3, view: textView('') });
  const put = await hold(page, 'slides/3/answer', 1);
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" />);
  const box = page.getByTestId(IDS.input);
  await box.fill('Ship it');
  await page.getByTestId(IDS.submit).click();
  await put.reached;

  await box.fill('Ship it on Friday');
  put.release();

  await expect(page.getByTestId(IDS.mine)).toHaveText('Ship it');
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  await expect(box).toHaveValue('Ship it on Friday');
  await expect(page.getByText('Answer sent')).toBeHidden();
});

test('WordCard_WhenTheGuestTypesDuringASend_ShouldKeepTheNewWordsAndTheirPlace', async ({
  mount,
  page,
}) => {
  await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
  const put = await hold(page, 'slides/3/words', 1);
  await mount(<WordCard code="482913" slide={3} status="live" />);
  const boxes = page.getByTestId(IDS.input);
  await boxes.nth(0).fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await put.reached;

  await boxes.nth(1).fill('Ready');
  put.release();

  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  await expect(boxes.nth(0)).toHaveValue('Calm');
  await expect(boxes.nth(1)).toHaveValue('Ready');
  await expect(boxes.nth(1)).toBeFocused();
  await expect(page.getByText('Answer sent')).toBeHidden();
});

for (const [name, view, card] of [
  ['OpenAnswerCard', textView('x '.repeat(90)), 'text'],
  ['WordCard', wordsView(['Calm', 'Ready', 'Tired']), 'words'],
] as const) {
  test(`${name}_WhenANewAnswerIsRefused_ShouldSayWhyAboveTheStoredOne`, async ({ mount, page }) => {
    const stub = await stubOpenResponses(page, { slide: 3, view });
    stub.reply(PROFANE);
    await mount(
      card === 'text' ? (
        <OpenAnswerCard code="482913" slide={3} status="live" />
      ) : (
        <WordCard code="482913" slide={3} status="live" />
      ),
    );
    await page.getByTestId(IDS.input).first().fill('rude');
    await page.getByTestId(IDS.submit).click();

    await expect(page.getByTestId(IDS.error)).toBeVisible();
    const error = (await page.getByTestId(IDS.error).boundingBox())!;
    const mine = (await page.getByTestId(IDS.mine).boundingBox())!;
    expect(error.y + error.height).toBeLessThanOrEqual(mine.y);
  });
}

// The guest page on a word-cloud or open-text slide, with the hub that opens and closes its round.
async function following(page: Page, mount: Mount, view: GuestResponseView) {
  await page.setViewportSize({ width: 390, height: 844 });
  const guest = liveOn(view.kind);
  const hub = await stubDeckHub(page, { audience: { state: guest.state } });
  await stubApi(page, { '/api/join/482913': { json: guest } });
  const stub = await stubOpenResponses(page, { slide: 3, view });
  await mount(<AppRoutes />, { hooksConfig: { route: '/j/482913' } });
  await expect(page.getByTestId(IDS.question)).toHaveText(QUESTION);
  return { hub, stub };
}

const CLOUD = { ...ROUND, type: 'wordCloud', slide: 3, guests: 2 } as const;
const WALL = { ...ROUND, type: 'openText', slide: 3, guests: 2 } as const;
const CLOSED = { phase: 'closed', revision: 5 } as const;
const NEVER_SENT = 'You didn’t tap Send, so nothing was sent.';
const NOT_SENT = 'Your answer wasn’t sent.';

test('WordCard_WhenTheRoundCloses_ShouldSayItIsClosedAndTakeNoMoreWords', async ({
  mount,
  page,
}) => {
  const { hub } = await following(page, mount, wordsView(['Calm']));
  const card = page.getByTestId(IDS.wordCard);
  await page.getByTestId(IDS.input).nth(1).focus();

  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [{ text: 'Calm', count: 2, hidden: false }] });

  await expect(card.getByText('Question closed')).toBeFocused();
  await expect(page.getByTestId(IDS.input)).toHaveCount(0);
  await expect(page.getByTestId(IDS.submit)).toHaveCount(0);
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  await expect(page.getByTestId(IDS.roomEntry)).toHaveText(['Calm']);
  await expect(card.locator('blockquote')).toHaveCount(0);
  await expect(card.getByText(NEVER_SENT)).toHaveCount(0);
});

test('WordCard_WhenTypedWordsWereNeverSent_ShouldSayNothingWasSent', async ({ mount, page }) => {
  const { hub } = await following(page, mount, wordsView([]));
  const card = page.getByTestId(IDS.wordCard);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.input).nth(2).fill('Ready');

  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });

  await expect(card.locator('blockquote p')).toHaveText(['Calm', 'Ready']);
  await expect(card.getByText(NEVER_SENT)).toBeVisible();
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
});

test('WordCard_WhenTheRoundClosesAfterARefusedSend_ShouldSayItWasNotSent', async ({
  mount,
  page,
}) => {
  const { hub, stub } = await following(page, mount, wordsView([]));
  const card = page.getByTestId(IDS.wordCard);
  stub.reply(PROFANE);
  await page.getByTestId(IDS.input).first().fill('rude');
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.error)).toBeVisible();

  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });

  await expect(page.getByTestId(IDS.error)).toHaveText(NOT_SENT);
  await expect(card.locator('blockquote')).toHaveText('rude');
  await expect(card.getByText(NEVER_SENT)).toHaveCount(0);
});

test('OpenAnswerCard_WhenTheRoundCloses_ShouldKeepTheGuestsAnswer', async ({ mount, page }) => {
  const { hub } = await following(page, mount, textView('Ship it'));
  const card = page.getByTestId(IDS.answerCard);
  await page.getByTestId(IDS.input).fill('Or wait');
  await page.getByTestId(IDS.submit).focus();

  hub.pushOpenText({
    ...WALL,
    ...CLOSED,
    answers: [{ number: 1, text: 'Ship it', hidden: false }],
  });

  await expect(card.getByText('Question closed')).toBeFocused();
  await expect(page.getByTestId(IDS.input)).toHaveCount(0);
  await expect(page.getByTestId(IDS.submit)).toHaveCount(0);
  await expect(page.getByTestId(IDS.mine)).toHaveText('Ship it');
  await expect(page.getByTestId(IDS.roomEntry)).toHaveText(['Ship it']);
  await expect(card.locator('blockquote')).toHaveText('Or wait');
  // An answer of theirs is stored and counts, so "nothing was sent" would be false.
  await expect(card.getByText(NEVER_SENT)).toHaveCount(0);
});

test('WordCard_WhenWordsAreStoredAndMoreTyped_ShouldNotSayNothingWasSent', async ({
  mount,
  page,
}) => {
  const { hub } = await following(page, mount, wordsView(['Calm']));
  const card = page.getByTestId(IDS.wordCard);
  await page.getByTestId(IDS.input).first().fill('Ready');

  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });

  await expect(card.locator('blockquote p')).toHaveText(['Ready']);
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  await expect(card.getByText(NEVER_SENT)).toHaveCount(0);
});

test('OpenAnswerCard_WhenTypedTextWasNeverSent_ShouldSayNothingWasSent', async ({
  mount,
  page,
}) => {
  const { hub } = await following(page, mount, textView(''));
  const card = page.getByTestId(IDS.answerCard);
  await page.getByTestId(IDS.input).fill('Or wait');

  hub.pushOpenText({ ...WALL, ...CLOSED, answers: [] });

  await expect(card.locator('blockquote')).toHaveText('Or wait');
  await expect(card.getByText(NEVER_SENT)).toBeVisible();
});

const WRONG_PHASE = { status: 409, json: { error: 'wrong_phase', message: 'Closed.' } };
const NOT_TAKING = 'This question isn’t taking answers right now.';

// The round closes while a send is on its way, and the server refuses it.
async function refusedAsItCloses(page: Page, mount: Mount) {
  const view = wordsView([]);
  const { hub } = await following(page, mount, view);
  const put = await hold(page, 'slides/3/words', 1);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await put.reached;
  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });
  await expect(page.getByTestId(IDS.input)).toHaveCount(0);
  await page.route(joinRoute('slides/3/response'), (route) =>
    route.fulfill({ json: { ...view, ...CLOSED } }),
  );
  const reread = page.waitForResponse(/slides\/3\/response$/);
  put.release(WRONG_PHASE);
  await painted(page, reread);
  await expect(page.getByTestId(IDS.error)).toHaveText(NOT_SENT);
  return hub;
}

for (const [name, round] of [
  ['TheRoundReopens', { revision: 6 }],
  ['ANewRoundStarts', { number: 2, revision: 6, round: 'round_2' }],
] as const) {
  test(`WordCard_When${name}AfterARefusedSend_ShouldDropTheOldError`, async ({ mount, page }) => {
    const hub = await refusedAsItCloses(page, mount);

    hub.pushWordCloud({ ...CLOUD, ...round, words: [] });

    await expect(page.getByTestId(IDS.input).first()).toBeEnabled();
    await expect(page.getByTestId(IDS.error)).toHaveCount(0);
    await expect(page.getByText(NOT_TAKING)).toHaveCount(0);
  });
}

const WENT_WRONG = 'That didn’t go through. Try again.';
const NOT_ALLOWED = 'That word isn’t allowed here. Try a different one.';

// Others' answers and a hide or restore raise the round's revision while it stays open.
for (const [card, path, view] of [
  ['WordCard', 'words', wordsView([])],
  ['OpenAnswerCard', 'answer', textView('')],
] as const)
  for (const [failure, sentence] of [
    ['ARefusedSend', NOT_ALLOWED],
    ['ANetworkFailure', WENT_WRONG],
  ] as const) {
    test(`${card}_WhenOthersSendAfter${failure}_ShouldKeepTheError`, async ({ mount, page }) => {
      const { hub, stub } = await following(page, mount, view);
      if (failure === 'ARefusedSend') stub.reply(PROFANE);
      else await page.route(joinRoute(`slides/3/${path}`), (route) => route.abort());
      await page.getByTestId(IDS.input).first().fill('Ready');
      await page.getByTestId(IDS.submit).click();
      await expect(page.getByTestId(IDS.error)).toHaveText(sentence);
      const push = (round: { phase?: 'closed'; revision: number }) =>
        view.kind === 'word-cloud'
          ? hub.pushWordCloud({
              ...CLOUD,
              ...round,
              words: [{ text: 'Calm', count: 3, hidden: false }],
            })
          : hub.pushOpenText({
              ...WALL,
              ...round,
              answers: [{ number: 1, text: 'Calm', hidden: false }],
            });

      push({ revision: 5 });

      await expect(page.getByTestId(IDS.roomEntry)).toHaveText(['Calm']);
      await expect(page.getByTestId(IDS.error)).toHaveText(sentence);

      // The same error ends once the round has closed and opened again.
      push({ phase: 'closed', revision: 6 });
      await expect(page.getByTestId(IDS.input)).toHaveCount(0);
      push({ revision: 7 });

      await expect(page.getByTestId(IDS.input).first()).toBeEnabled();
      await expect(page.getByTestId(IDS.error)).toHaveCount(0);
    });
  }

// A reconnect reads the view again. A close and reopening missed meanwhile can't be told from others' answers.
for (const [name, round, errors] of [
  ['TheRoundIsStillOpen', { revision: 6 }, 1],
  ['ANewRoundHasStarted', { number: 2, revision: 6, round: 'round_2' }, 0],
] as const) {
  test(`WordCard_WhenReconnectedAfterAFailedSendAnd${name}_Should${errors ? 'Keep' : 'Drop'}TheError`, async ({
    mount,
    page,
  }) => {
    await stubOpenResponses(page, { slide: 3, view: wordsView([]) });
    await page.route(joinRoute('slides/3/words'), (route) => route.abort());
    const card = await mount(<WordCard code="482913" slide={3} status="live" />);
    await page.getByTestId(IDS.input).first().fill('Ready');
    await page.getByTestId(IDS.submit).click();
    await expect(page.getByTestId(IDS.error)).toHaveText(WENT_WRONG);

    await card.update(<WordCard code="482913" slide={3} status="reconnecting" />);
    await page.route(joinRoute('slides/3/response'), (route) =>
      route.fulfill({ json: { ...wordsView([]), ...round, question: 'Read again?' } }),
    );
    await card.update(<WordCard code="482913" slide={3} status="live" />);

    await expect(page.getByTestId(IDS.question)).toHaveText('Read again?');
    await expect(page.getByTestId(IDS.error)).toHaveCount(errors);
  });
}

for (const [card, path, view, stored, Card] of [
  ['WordCard', 'words', wordsView([]), wordsView(['Ready']), WordCard],
  ['OpenAnswerCard', 'answer', textView(''), textView('Ready'), OpenAnswerCard],
] as const) {
  const element = (status: 'live' | 'reconnecting') => (
    <Card code="482913" slide={3} status={status} />
  );
  const entry = view.kind === 'word-cloud' ? IDS.mineEntry : IDS.mine;

  // Drops the connection and brings it back, with read as the answer to the card's next GETs.
  async function reconnect(
    page: Page,
    card: Awaited<ReturnType<Mount>>,
    read: () => Reply | { json: GuestResponseView },
  ) {
    await card.update(element('reconnecting'));
    await page.route(joinRoute('slides/3/response'), (route) => route.fulfill(read()));
    const answered = page.waitForResponse(joinRoute('slides/3/response'));
    await card.update(element('live'));
    await painted(page, answered);
  }

  async function send(page: Page) {
    await page.getByTestId(IDS.input).first().fill('Ready');
    await page.getByTestId(IDS.submit).click();
  }

  test(`${card}_WhenAReadShowsTheAnswerWhoseReplyWasLost_ShouldDropTheError`, async ({
    mount,
    page,
  }) => {
    await stubOpenResponses(page, { slide: 3, view });
    await page.route(joinRoute(`slides/3/${path}`), (route) => route.abort());
    const component = await mount(element('live'));
    await send(page);
    await expect(page.getByTestId(IDS.error)).toHaveText(WENT_WRONG);

    await reconnect(page, component, () => ({ json: stored }));

    await expect(page.getByTestId(entry)).toHaveText('Ready');
    await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  });

  test(`${card}_WhenASendSucceedsAfterAReconnect_ShouldDropTheEarlierError`, async ({
    mount,
    page,
  }) => {
    const stub = await stubOpenResponses(page, { slide: 3, view });
    stub.reply(PROFANE);
    const put = await hold(page, `slides/3/${path}`, 2);
    const component = await mount(element('live'));
    await send(page);
    await expect(page.getByTestId(IDS.error)).toHaveText(NOT_ALLOWED);
    await page.getByTestId(IDS.submit).click();
    await put.reached;
    await reconnect(page, component, () => ({ json: view }));

    put.release();

    await expect(page.getByTestId(entry)).toHaveText('Ready');
    await expect(page.getByTestId(IDS.error)).toHaveCount(0);
  });

  test(`${card}_WhenTheReadAfterAReconnectFails_ShouldShowWhyTheReadFailed`, async ({
    mount,
    page,
  }) => {
    const stub = await stubOpenResponses(page, { slide: 3, view });
    stub.reply(PROFANE);
    const component = await mount(element('live'));
    await send(page);
    await expect(page.getByTestId(IDS.error)).toHaveText(NOT_ALLOWED);

    await reconnect(page, component, () => ({
      status: 429,
      json: { error: 'too_many_answers', message: 'Slow down.' },
    }));

    await expect(page.getByTestId(IDS.input)).toHaveCount(0);
    await expect(page.getByTestId(IDS.error)).toHaveText(
      'You’re sending too fast. Wait a moment and try again.',
    );

    // The send's error is still due once the card is back.
    await reconnect(page, component, () => ({ json: view }));

    await expect(page.getByTestId(IDS.error)).toHaveText(NOT_ALLOWED);
  });
}

for (const [kind, view] of [
  ['WordCard', wordsView([])],
  ['OpenAnswerCard', textView('')],
] as const) {
  const push = (
    hub: Awaited<ReturnType<typeof following>>['hub'],
    round: { phase?: 'closed'; revision: number },
  ) =>
    view.kind === 'word-cloud'
      ? hub.pushWordCloud({ ...CLOUD, ...round, words: [] })
      : hub.pushOpenText({ ...WALL, ...round, answers: [] });

  test(`${kind}_WhenTheGuestTypesOnDuringARefusedSendAndTheRoundCloses_ShouldNotSayTheyNeverTappedSend`, async ({
    mount,
    page,
  }) => {
    const { hub } = await following(page, mount, view);
    const put = await hold(
      page,
      view.kind === 'word-cloud' ? 'slides/3/words' : 'slides/3/answer',
      1,
    );
    const box = page.getByTestId(IDS.input).first();
    await box.fill('rude');
    await page.getByTestId(IDS.submit).click();
    await put.reached;
    await box.fill('ruder');
    put.release(PROFANE);
    await expect(page.getByTestId(IDS.error)).toBeVisible();

    push(hub, CLOSED);

    await expect(page.getByTestId(IDS.error)).toHaveText(NOT_SENT);
    await expect(page.locator('blockquote')).toHaveText('ruder');
    await expect(page.getByText(NEVER_SENT)).toHaveCount(0);
  });

  test(`${kind}_WhenTheRoundReopensUnderTheClosedLine_ShouldFocusTheQuestion`, async ({
    mount,
    page,
  }) => {
    const { hub } = await following(page, mount, view);
    await page.getByTestId(IDS.input).first().focus();
    push(hub, CLOSED);
    await expect(page.getByText('Question closed')).toBeFocused();

    push(hub, { revision: 6 });

    await expect(page.getByTestId(IDS.input).first()).toBeEnabled();
    await expect(page.getByTestId(IDS.question)).toBeFocused();
  });

  test(`${kind}_WhenTheSidewaysHintIsPutOffWithTheFocus_ShouldFocusTheQuestion`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => window.localStorage.clear());
    const draft = { ...view, phase: 'draft', revision: 0, round: undefined } as GuestResponseView;
    const { hub } = await following(page, mount, draft);
    await page.getByTestId(GUEST_TEST_IDS.portraitHintClose).focus();

    push(hub, { revision: 4 });

    await expect(page.getByTestId(GUEST_TEST_IDS.portraitHint)).toBeHidden();
    await expect(page.getByTestId(IDS.question)).toBeFocused();
  });
}

test('OpenAnswerCard_WhenTheRoundIsADraft_ShouldSayItIsNotOpenYet', async ({ mount, page }) => {
  await stubOpenResponses(page, {
    slide: 3,
    view: {
      phase: 'draft',
      number: 1,
      revision: 0,
      revealed: true,
      kind: 'open-text',
      question: QUESTION,
      guests: 0,
      mineText: '',
    },
  });
  await mount(<OpenAnswerCard code="482913" slide={3} status="live" presenter="Sam" />);

  await expect(page.getByTestId(IDS.answerCard)).toContainText(
    'Sam hasn’t opened this question yet. It opens by itself, so keep this page open.',
  );
  await expect(page.getByTestId(IDS.input)).toBeDisabled();
  await expect(page.getByTestId(IDS.submit)).toBeDisabled();
});

test('WordCard_WhenTheRoundClosesDuringASend_ShouldShowTheStoredWords', async ({ mount, page }) => {
  const { hub } = await following(page, mount, wordsView([]));
  const card = page.getByTestId(IDS.wordCard);
  const put = await hold(page, 'slides/3/words', 1);
  await page.getByTestId(IDS.input).first().fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await put.reached;

  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });
  await expect(card.getByText('Question closed')).toBeFocused();
  put.release({ status: 200, json: { words: ['Calm'] } });

  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  await expect(card.locator('blockquote')).toHaveCount(0);
  await expect(card.getByText(NEVER_SENT)).toHaveCount(0);
  await expect(page.getByTestId(IDS.error)).toHaveCount(0);
});

test('WordCard_WhenTheRoundReopens_ShouldTakeWordsAgain', async ({ mount, page }) => {
  const { hub, stub } = await following(page, mount, wordsView([]));
  const first = page.getByTestId(IDS.input).first();
  await first.fill('Calm');
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Calm']);
  hub.pushWordCloud({ ...CLOUD, ...CLOSED, words: [] });
  await expect(page.getByTestId(IDS.input)).toHaveCount(0);

  hub.pushWordCloud({ ...CLOUD, revision: 6, words: [] });

  await expect(first).toBeEnabled();
  for (const box of await page.getByTestId(IDS.input).all()) await expect(box).toHaveValue('');
  await first.fill('Ready');
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.mineEntry)).toHaveText(['Ready']);
  expect(stub.sends.at(-1)).toEqual({ round: 'round_1', revision: 6, words: ['Ready'] });
});
