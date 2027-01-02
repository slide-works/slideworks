import { test, expect } from '@playwright/experimental-ct-react';
import { talk } from '../../test-support/fixtures/talkResults';
import { pageWidth } from '../../test-support/phone';
import { QuestionCard } from './QuestionCard';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { ChoicesAnswers, RoundAnswers, RoundType, TalkQuestion } from './types';

const byRounds = talk.questions.filter((question) => question.rounds.length === 2);
// A poll, then scales with another question and another number of answers.
const twoTypes = byRounds[0];
const twoPolls = byRounds[1];
const oneRound = talk.questions[0];

// The one round of a question, with nobody in it.
const empty = (answers: RoundAnswers, type: RoundType): TalkQuestion => ({
  ...oneRound,
  rounds: [{ ...oneRound.rounds[0], type, answered: 0, answers }],
});
const noOptions: ChoicesAnswers = { kind: 'choices', options: [{ text: 'Yes', count: 0 }] };

const props = { joined: talk.joined, deckId: 'deck', readAt: 1, comparing: false, compared: {} };

test('QuestionCard_WhenThereAreTwoRounds_ShouldShowTheNewestWithASwitch', async ({
  mount,
  page,
}) => {
  const card = await mount(<QuestionCard {...props} question={twoPolls} />);
  const round = (number: number) => page.getByRole('button', { name: `Round ${number}` });

  await expect(page.getByRole('group', { name: twoPolls.rounds[1].question })).toBeVisible();
  await expect(round(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(round(1)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId(IDS.cardSubline)).toContainText('36 of 42 answered');
  await round(1).click();
  await expect(round(1)).toBeFocused();
  await expect(page.getByTestId(IDS.cardSubline)).toContainText('37 of 42 answered');

  // A live refresh leaves the round picked by hand.
  await card.update(<QuestionCard {...props} readAt={2} question={twoPolls} />);
  await expect(round(1)).toHaveAttribute('aria-pressed', 'true');

  // No switch while comparing, and the newest stays when comparing stops.
  await card.update(<QuestionCard {...props} comparing question={twoPolls} />);
  await expect(page.getByTestId(IDS.rounds)).toHaveCount(0);
  await expect(page.getByTestId(IDS.cardSubline)).toContainText('36 of 42 answered');
  await card.update(<QuestionCard {...props} question={twoPolls} />);
  await expect(round(2)).toHaveAttribute('aria-pressed', 'true');

  await card.update(<QuestionCard {...props} question={oneRound} />);
  await expect(page.getByTestId(IDS.cardTitle)).toHaveText(oneRound.rounds[0].question);
  await expect(page.getByTestId(IDS.rounds)).toHaveCount(0);
});

test('QuestionCard_WhenRoundsAreOfTwoTypes_ShouldNameTheShownOne', async ({ mount, page }) => {
  await mount(<QuestionCard {...props} question={twoTypes} />);

  await expect(page.getByTestId(IDS.cardTitle)).toHaveText('How big is too big?');
  await expect(page.getByTestId(IDS.cardSubline)).toHaveText(
    'Scales · slide 4 · 31 of 42 answered',
  );
  await expect(page.getByTestId(IDS.scales)).toHaveCount(1);
  await page.getByRole('button', { name: 'Round 1' }).click();

  await expect(page.getByTestId(IDS.cardTitle)).toHaveText('How big is a normal change here?');
  await expect(page.getByTestId(IDS.cardSubline)).toHaveText('Poll · slide 4 · 33 of 42 answered');
  await expect(page.getByTestId(IDS.choices)).toHaveCount(1);
  await expect(page.getByTestId(IDS.scales)).toHaveCount(0);
});

test('QuestionCard_WhenTheOtherTalkHasANote_ShouldShowItInAPill', async ({ mount, page }) => {
  await mount(
    <QuestionCard {...props} comparing question={oneRound} compared={{ note: 'This talk only' }} />,
  );

  await expect(page.getByTestId(IDS.compareNote)).toHaveText('This talk only');
});

const untitled = (slide: number | null): TalkQuestion => ({
  ...oneRound,
  slide,
  rounds: [{ ...oneRound.rounds[0], question: '' }],
});

test('QuestionCard_WhenTheTitleIsEmpty_ShouldNameTheSlide', async ({ mount, page }) => {
  const card = await mount(<QuestionCard {...props} question={untitled(3)} />);
  await expect(page.getByTestId(IDS.cardTitle)).toHaveText('Question on slide 3');

  await card.update(<QuestionCard {...props} question={untitled(null)} />);
  await expect(page.getByTestId(IDS.cardTitle)).toHaveText('A question');
});

test('QuestionCard_WhenALongQuestionHasASwitchOnASmallPhone_ShouldStayInside', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const long = 'Unbreakable'.repeat(11);
  const question = {
    ...twoPolls,
    rounds: twoPolls.rounds.map((round) => ({ ...round, question: long })),
  };
  await mount(<QuestionCard {...props} question={question} />);

  await expect(page.getByTestId(IDS.cardTitle)).toHaveText(long);
  await expect(page.getByTestId(IDS.rounds)).toBeInViewport({ ratio: 1 });
  expect(await pageWidth(page)).toBeLessThanOrEqual(320);
});

test('QuestionCard_WhenNobodyAnswered_ShouldSaySoInsteadOfTheKind', async ({ mount, page }) => {
  const card = await mount(<QuestionCard {...props} question={empty(noOptions, 'poll')} />);

  await expect(page.getByTestId(IDS.nobody)).toHaveText('Opened, but nobody answered.');
  await expect(page.getByTestId(IDS.choices)).toHaveCount(0);

  const words: RoundAnswers = { kind: 'words', words: [], total: 0, hidden: 0 };
  await card.update(<QuestionCard {...props} question={empty(words, 'wordCloud')} />);
  await expect(page.getByTestId(IDS.nobody)).toHaveCount(1);
  await expect(page.getByTestId(IDS.words)).toHaveCount(0);
});

test('QuestionCard_WhenNobodyAnsweredAndComparing_ShouldKeepTheOtherTalksBars', async ({
  mount,
  page,
}) => {
  const other = { answers: noOptions, answered: 7, label: '2026-12-10 10:30 UTC+07' };
  await mount(
    <QuestionCard {...props} comparing compared={{ other }} question={empty(noOptions, 'poll')} />,
  );

  await expect(page.getByTestId(IDS.nobody)).toHaveCount(1);
  await expect(page.getByTestId(IDS.choices)).toHaveCount(1);
});

test('QuestionCard_WhenEveryAnswerIsHidden_ShouldLeaveItToTheKind', async ({ mount, page }) => {
  const words: RoundAnswers = { kind: 'words', words: [], total: 0, hidden: 2 };
  await mount(<QuestionCard {...props} question={empty(words, 'wordCloud')} />);

  await expect(page.getByTestId(IDS.words)).toHaveCount(1);
  await expect(page.getByTestId(IDS.nobody)).toHaveCount(0);
});
