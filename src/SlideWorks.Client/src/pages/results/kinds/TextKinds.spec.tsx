import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { answerPage, talk } from '../../../test-support/fixtures/talkResults';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { AnswerKind, RoundAnswers, TalkRound, TextAnswer } from '../types';
import { Questions } from './Questions';
import { Quiz } from './Quiz';
import { Texts } from './Texts';
import { Words } from './Words';

type Of<K extends AnswerKind> = Extract<RoundAnswers, { kind: K }>;

// The sample talk's round of a kind, with its answers.
function sample<K extends AnswerKind>(kind: K): { round: TalkRound; answers: Of<K> } {
  const round = talk.questions.flatMap((q) => q.rounds).find((r) => r.answers.kind === kind)!;
  return { round, answers: round.answers as Of<K> };
}

const words = sample('words');
const texts = sample('texts');
const questions = sample('questions');
const quiz = sample('quiz');
const shared = { deckId: 'd1', readAt: 1 };

const numbered = (count: number, from = 1): TextAnswer[] =>
  Array.from({ length: count }, (_, i) => ({ number: from + i, text: `Answer ${from + i}` }));

const many = (total: number, hidden = 0): Of<'texts'> => ({
  kind: 'texts',
  answers: numbered(Math.min(total, 5)),
  total,
  hidden,
});

// Pages of 100 from `all()`, as the server gives them. `fail()` is asked once for each request.
async function stubPages(page: Page, all: () => TextAnswer[], fail: () => boolean = () => false) {
  const asked: number[] = [];
  await page.route(/\/api\/decks\/d1\/results\/rounds\/[^/]+\/answers\?after=\d+$/, (route) => {
    const after = Number(new URL(route.request().url()).searchParams.get('after'));
    asked.push(after);
    if (fail()) return route.fulfill({ status: 500, json: { message: 'The server is busy.' } });
    const rest = all().filter((answer) => answer.number > after);
    const answers = rest.slice(0, 100);
    const next = rest.length > 100 ? answers[99].number : null;
    return route.fulfill({ json: { answers, total: all().length, next } });
  });
  return asked;
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('Texts_WhenAllAreShown_ShouldReadEveryPage', async ({ mount, page }) => {
  const asked = await stubPages(page, () => numbered(250));
  await mount(<Texts {...shared} round={texts.round} answers={many(250)} />);
  const items = page.getByTestId(IDS.text);
  const toggle = page.getByTestId(IDS.textsToggle);
  const more = page.getByTestId(IDS.textsMore);
  await expect(items).toHaveCount(5);
  await expect(toggle).toHaveText('Show all 250 answers');
  expect(asked).toEqual([]);

  await toggle.click();
  await expect(items).toHaveCount(100);
  await expect(toggle).toHaveText('Show fewer');
  await expect(toggle).toBeFocused();
  await expect(more).toHaveText('Show 100 more');

  await more.click();
  await expect(items).toHaveCount(200);
  await expect(more).toBeFocused();

  await more.click();
  await expect(items).toHaveCount(250);
  await expect(items.last()).toHaveText('Answer 250');
  await expect(more).toHaveCount(0);
  await expect(items.nth(200)).toBeFocused();
  expect(asked).toEqual([0, 100, 200]);

  await toggle.click();
  await expect(items).toHaveCount(5);
  await expect(toggle).toHaveText('Show all 250 answers');
  await expect(toggle).toBeFocused();
});

test('Texts_WhenAPageFails_ShouldSayItAndLetYouTryAgain', async ({ mount, page }) => {
  let failing = false;
  const asked = await stubPages(
    page,
    () => numbered(250),
    () => failing,
  );
  await mount(<Texts {...shared} round={texts.round} answers={many(250)} />);
  await page.getByTestId(IDS.textsToggle).click();
  await expect(page.getByTestId(IDS.text)).toHaveCount(100);

  failing = true;
  await page.getByTestId(IDS.textsMore).click();

  await expect(page.getByTestId(IDS.textsFailed)).toHaveText('The server is busy.');
  await expect(page.getByTestId(IDS.text)).toHaveCount(100);
  await expect(page.getByTestId(IDS.textsRetry)).toBeFocused();

  failing = false;
  await page.getByTestId(IDS.textsRetry).click();

  await expect(page.getByTestId(IDS.text)).toHaveCount(200);
  await expect(page.getByTestId(IDS.textsFailed)).toHaveCount(0);
  await expect(page.getByTestId(IDS.textsMore)).toBeFocused();
  expect(asked).toEqual([0, 100, 100]);
});

test('keeps the first five when the first page fails, and reads it on Try again', async ({
  mount,
  page,
}) => {
  let failing = true;
  await stubPages(
    page,
    () => numbered(25),
    () => failing,
  );
  await mount(<Texts {...shared} round={texts.round} answers={many(25)} />);

  await page.getByTestId(IDS.textsToggle).click();
  await expect(page.getByTestId(IDS.textsFailed)).toBeVisible();
  await expect(page.getByTestId(IDS.text)).toHaveCount(5);

  failing = false;
  await page.getByTestId(IDS.textsRetry).click();

  await expect(page.getByTestId(IDS.text)).toHaveCount(25);
  await expect(page.getByTestId(IDS.textsRetry)).toHaveCount(0);
  await expect(page.getByTestId(IDS.text).nth(5)).toBeFocused();
});

test('reads an open list again with the answers that came meanwhile', async ({ mount, page }) => {
  let total = 25;
  await stubPages(page, () => numbered(total));
  const component = await mount(<Texts {...shared} round={texts.round} answers={many(total)} />);
  await page.getByTestId(IDS.textsToggle).click();
  await expect(page.getByTestId(IDS.text)).toHaveCount(25);

  total = 28;
  await component.update(
    <Texts deckId="d1" readAt={2} round={texts.round} answers={many(total)} />,
  );

  await expect(page.getByTestId(IDS.text)).toHaveCount(28);
  await expect(page.getByTestId(IDS.textsToggle)).toHaveText('Show fewer');
});

test('keeps the focus in the card when every answer is hidden while the list is open', async ({
  mount,
  page,
}) => {
  let total = 25;
  await stubPages(page, () => numbered(total));
  const component = await mount(<Texts {...shared} round={texts.round} answers={many(total)} />);
  await page.getByTestId(IDS.textsToggle).click();
  await expect(page.getByTestId(IDS.text)).toHaveCount(25);
  await expect(page.getByTestId(IDS.textsToggle)).toBeFocused();

  total = 0;
  await component.update(
    <Texts deckId="d1" readAt={2} round={texts.round} answers={many(0, 25)} />,
  );

  await expect(page.getByTestId(IDS.text)).toHaveCount(0);
  await expect(page.getByTestId(IDS.texts)).toBeFocused();
});

// A fetch of a page that waits until the test lets it go.
async function holdPages(page: Page, all: () => TextAnswer[]) {
  const gate = { held: false, waiting: [] as (() => void)[] };
  await page.route(/\/answers\?after=\d+$/, async (route) => {
    const after = Number(new URL(route.request().url()).searchParams.get('after'));
    if (gate.held) await new Promise<void>((resolve) => gate.waiting.push(resolve));
    const rest = all().filter((answer) => answer.number > after);
    const answers = rest.slice(0, 100);
    const next = rest.length > 100 ? answers[99].number : null;
    await route.fulfill({ json: { answers, total: all().length, next } });
  });
  return {
    hold: () => {
      gate.held = true;
    },
    release: () => {
      gate.held = false;
      gate.waiting.splice(0).forEach((resolve) => resolve());
    },
    waiting: () => gate.waiting.length,
  };
}

test('says Loading for a read that was asked for, and not for a refresh', async ({
  mount,
  page,
}) => {
  const pages = await holdPages(page, () => numbered(250));
  const component = await mount(<Texts {...shared} round={texts.round} answers={many(250)} />);
  const loading = component.getByRole('status');
  const toggle = page.getByTestId(IDS.textsToggle);
  const more = page.getByTestId(IDS.textsMore);

  pages.hold();
  await toggle.click();
  await expect(loading).toHaveText('Loading…');
  pages.release();
  await expect(page.getByTestId(IDS.text)).toHaveCount(100);

  pages.hold();
  await component.update(<Texts deckId="d1" readAt={2} round={texts.round} answers={many(250)} />);
  await expect.poll(() => pages.waiting()).toBe(1);
  await expect(loading).toHaveCount(0);
  await expect(more).toHaveAttribute('aria-disabled', 'false');

  // Pressed while the refresh is on its way.
  await more.click();
  await expect(loading).toHaveText('Loading…');
  pages.release();
  await expect(page.getByTestId(IDS.text)).toHaveCount(200);
  await expect(loading).toHaveCount(0);
});

for (const width of [1280, 360]) {
  test(`brings Show fewer back into view at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 700 });
    await stubPages(page, () => numbered(100));
    await mount(
      <div>
        <div style={{ height: 900 }} />
        <Texts {...shared} round={texts.round} answers={many(100)} />
        <div style={{ height: 2000 }} />
      </div>,
    );
    const toggle = page.getByTestId(IDS.textsToggle);
    await toggle.click();
    await expect(page.getByTestId(IDS.text)).toHaveCount(100);

    await toggle.click();

    await expect(page.getByTestId(IDS.text)).toHaveCount(5);
    // Scrolling stops on whole pixels, so a fraction of one can be left over.
    await expect(toggle).toBeInViewport({ ratio: 0.95 });
    await expect(toggle).toBeFocused();
  });
}

test('leaves the focus where it is when a button goes long after its press', async ({
  mount,
  page,
}) => {
  let total = 250;
  await stubPages(page, () => numbered(total));
  const component = await mount(<Texts {...shared} round={texts.round} answers={many(total)} />);
  await page.getByTestId(IDS.textsToggle).click();
  await page.getByTestId(IDS.textsMore).click();
  await expect(page.getByTestId(IDS.text)).toHaveCount(200);
  await expect(page.getByTestId(IDS.textsMore)).toBeFocused();

  total = 150;
  await component.update(
    <Texts deckId="d1" readAt={2} round={texts.round} answers={many(total)} />,
  );

  await expect(page.getByTestId(IDS.textsMore)).toHaveCount(0);
  await expect(page.getByTestId(IDS.textsToggle)).toBeFocused();
});

test('keeps the focus in the list when the focused answer is hidden', async ({ mount, page }) => {
  let hidden = 0;
  await stubPages(page, () => numbered(25).filter((answer) => answer.number !== hidden));
  const component = await mount(<Texts {...shared} round={texts.round} answers={many(25)} />);
  const items = page.getByTestId(IDS.text);
  await page.getByTestId(IDS.textsToggle).click();
  await expect(items).toHaveCount(25);
  await items.nth(10).focus();

  hidden = 11;
  await component.update(
    <Texts deckId="d1" readAt={2} round={texts.round} answers={many(24, 1)} />,
  );

  await expect(items).toHaveCount(24);
  await expect(items.nth(10)).toHaveText('Answer 12');
  await expect(items.nth(10)).toBeFocused();
});

test('puts the pill under a question when the text is large on a phone', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addStyleTag({ content: ':root { font-size: 32px }' });
  await mount(
    <div className="px-4">
      <div className="panel p-4">
        <Questions {...shared} round={questions.round} answers={questions.answers} />
      </div>
    </div>,
  );

  for (const row of await page.getByTestId(IDS.question).all()) {
    const text = (await row.locator('span[dir]').boundingBox())!;
    const pill = (await row.locator('.pill').boundingBox())!;
    expect(text.width).toBeGreaterThan(200);
    expect(pill.y).toBeGreaterThanOrEqual(text.y + text.height);
  }
  expect(await overflow(page)).toBe(0);
});

test('sizes words by how often they were sent, up to a limit', async ({ mount, page }) => {
  const size = (nth: number) =>
    page
      .getByTestId(IDS.word)
      .nth(nth)
      .evaluate((item) => parseFloat(getComputedStyle(item).fontSize));
  const cloud = (list: { text: string; count: number }[]) => (
    <Words
      {...shared}
      round={words.round}
      answers={{ kind: 'words', words: list, total: list.length, hidden: 0 }}
    />
  );
  const component = await mount(
    cloud(Array.from({ length: 40 }, (_, i) => ({ text: `word${i}`, count: 1 }))),
  );
  expect(await size(0)).toBeCloseTo(15.4, 1);

  await component.update(
    cloud([
      { text: 'late', count: 340 },
      { text: 'calm', count: 1 },
    ]),
  );

  expect(await size(0)).toBeCloseTo(34.6, 1);
  expect(await size(1)).toBeLessThan(15);
});

const long = 'x'.repeat(200);
const odd = [long, 'เขียน pull request ให้เล็กลง', 'اطلب المراجعة في وقت أبكر', '<b>bold</b>'];

test('shows long, Thai, Arabic and HTML-like answers as typed, within 320 px', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });

  await mount(
    <div className="bg-panel p-4">
      <Texts
        {...shared}
        round={texts.round}
        answers={{
          kind: 'texts',
          answers: odd.map((text, i) => ({ number: i + 1, text })),
          total: 4,
          hidden: 0,
        }}
      />
      <Words
        {...shared}
        round={words.round}
        answers={{ kind: 'words', words: [{ text: long, count: 3 }], total: 1, hidden: 0 }}
      />
      <Questions
        {...shared}
        round={questions.round}
        answers={{
          kind: 'questions',
          items: [{ text: long, votes: 1, answered: false }],
          total: 1,
          hidden: 0,
        }}
      />
      <Quiz
        {...shared}
        round={quiz.round}
        answers={{ kind: 'quiz', places: [{ place: 1, name: long, points: 9 }], questions: [] }}
      />
    </div>,
  );

  await expect(page.getByTestId(IDS.text)).toHaveText(odd);
  await expect(page.getByTestId(IDS.texts).locator('b')).toHaveCount(0);
  await expect(page.getByTestId(IDS.textsToggle)).toHaveCount(0);
  expect(await overflow(page)).toBe(0);
});

test('Words_WhenSomeAreHidden_ShouldSayHowMany', async ({ mount, page }) => {
  await mount(<Words {...shared} round={words.round} answers={words.answers} />);

  await expect(page.getByTestId(IDS.hidden)).toHaveText('1 hidden word left out');
  await expect(page.getByTestId(IDS.word)).toHaveCount(10);
  await expect(page.getByTestId(IDS.word).first()).toHaveText('late 9');
  await expect(page.getByTestId(IDS.wordsToggle)).toHaveCount(0);
});

test('shows 40 words, then all of them without asking the server', async ({ mount, page }) => {
  let requests = 0;
  await page.route('**/api/**', (route) => {
    requests++;
    return route.abort();
  });
  const list = Array.from({ length: 55 }, (_, i) => ({ text: `word${i}`, count: 55 - i }));
  await mount(
    <Words
      {...shared}
      round={words.round}
      answers={{ kind: 'words', words: list, total: 55, hidden: 0 }}
    />,
  );
  const items = page.getByTestId(IDS.word);
  const toggle = page.getByTestId(IDS.wordsToggle);
  await expect(items).toHaveCount(40);
  const size = (nth: number) =>
    items.nth(nth).evaluate((item) => parseFloat(getComputedStyle(item).fontSize));
  expect(await size(0)).toBeGreaterThan(await size(39));

  await expect(toggle).toHaveText('Show all 55 words');
  await toggle.click();

  await expect(items).toHaveCount(55);
  await expect(toggle).toHaveText('Show fewer');
  await expect(toggle).toBeFocused();
  expect(requests).toBe(0);
});

test('shows one word that everyone sent', async ({ mount, page }) => {
  await mount(
    <Words
      {...shared}
      round={words.round}
      answers={{ kind: 'words', words: [{ text: 'late', count: 34 }], total: 1, hidden: 0 }}
    />,
  );

  await expect(page.getByTestId(IDS.word)).toHaveText(['late 34']);
});

test('Texts_WhenSomeAreHidden_ShouldSayHowMany', async ({ mount, page }) => {
  await mount(<Texts {...shared} round={texts.round} answers={texts.answers} />);

  await expect(page.getByTestId(IDS.hidden)).toHaveText('2 hidden answers left out');
  await expect(page.getByTestId(IDS.text)).toHaveCount(5);
});

test('Questions_WhenSomeAreHidden_ShouldSayHowMany', async ({ mount, page }) => {
  await mount(<Questions {...shared} round={questions.round} answers={questions.answers} />);

  await expect(page.getByTestId(IDS.hidden)).toHaveText('1 hidden question left out');
  await expect(page.getByTestId(IDS.question)).toHaveCount(3);
  await expect(page.getByTestId(IDS.question).first()).toContainText('▲ 14');
  await expect(page.getByTestId(IDS.question).first()).toContainText('Answered');
  await expect(page.getByTestId(IDS.question).nth(2)).toContainText('Open');
  await expect(page.getByTestId(IDS.questionsTop)).toHaveText('Top 3 of 9 by votes');
});

test('leaves out the top line with three questions or fewer', async ({ mount, page }) => {
  await mount(
    <Questions
      {...shared}
      round={questions.round}
      answers={{ ...questions.answers, items: questions.answers.items.slice(0, 3), total: 3 }}
    />,
  );

  await expect(page.getByTestId(IDS.question)).toHaveCount(3);
  await expect(page.getByTestId(IDS.questionsTop)).toHaveCount(0);
});

test('shows only the hidden line when everything is hidden', async ({ mount, page }) => {
  await mount(
    <div>
      <Words
        {...shared}
        round={words.round}
        answers={{ kind: 'words', words: [], total: 0, hidden: 3 }}
      />
      <Texts {...shared} round={texts.round} answers={many(0, 3)} />
      <Questions
        {...shared}
        round={questions.round}
        answers={{ kind: 'questions', items: [], total: 0, hidden: 3 }}
      />
    </div>,
  );

  await expect(page.getByTestId(IDS.words)).toHaveText('3 hidden words left out');
  await expect(page.getByTestId(IDS.texts)).toHaveText('3 hidden answers left out');
  await expect(page.getByTestId(IDS.questions)).toHaveText('3 hidden questions left out');
});

test('Quiz_WhenPlayed_ShouldLinkToWhoPickedWhat', async ({ mount, page }) => {
  await mount(<Quiz {...shared} round={quiz.round} answers={quiz.answers} />);

  await expect(page.getByTestId(IDS.quizPlace)).toHaveText([
    '1.Mei1,786',
    '2.Arun1,642',
    '3.Ploy1,515',
  ]);
  await expect(page.getByTestId(IDS.quizLink)).toHaveAttribute(
    'href',
    `/decks/d1/quiz-results?run=${quiz.round.id}`,
  );
});

test('shows the two places of a quiz with two players', async ({ mount, page }) => {
  await mount(
    <Quiz
      {...shared}
      round={quiz.round}
      answers={{ ...quiz.answers, places: quiz.answers.places.slice(0, 2) }}
    />,
  );

  await expect(page.getByTestId(IDS.quizPlace)).toHaveCount(2);
});

test('says that nobody scored, and still links', async ({ mount, page }) => {
  await mount(<Quiz {...shared} round={quiz.round} answers={{ ...quiz.answers, places: [] }} />);

  await expect(page.getByTestId(IDS.quiz)).toContainText('Nobody scored.');
  await expect(page.getByTestId(IDS.quizPlace)).toHaveCount(0);
  await expect(page.getByTestId(IDS.quizLink)).toBeVisible();
});

for (const width of [720, 360]) {
  test(`screenshot: TextKinds at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });

    const cards = await mount(
      <div className="flex flex-col gap-4 bg-panel p-4">
        <Words {...shared} round={words.round} answers={words.answers} />
        <Texts
          {...shared}
          round={texts.round}
          answers={{
            ...texts.answers,
            answers: [
              ...texts.answers.answers.slice(0, 3),
              ...answerPage.answers.slice(0, 2),
              { number: 99, text: long },
            ],
          }}
        />
        <Questions {...shared} round={questions.round} answers={questions.answers} />
        <Quiz {...shared} round={quiz.round} answers={quiz.answers} />
      </div>,
    );

    await expect(cards).toHaveScreenshot(`text-kinds-${width}.png`);
  });
}
