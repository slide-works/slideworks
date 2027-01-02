import { describe, expect, it } from 'vitest';
import { talk } from '../../../test-support/fixtures/talkResults';
import type { RoundAnswers, TalkQuestion } from '../types';
import { compareTalks } from './compareTalks';

const LABEL = '2026-12-10 10:30 UTC+07';

const newestOf = (question: TalkQuestion) => question.rounds[question.rounds.length - 1];
const questionOf = (kind: RoundAnswers['kind']) =>
  talk.questions.find((each) => !each.quick && newestOf(each).answers.kind === kind)!;

// The same question as the other talk has it, changed by `change`.
function theirs(mine: TalkQuestion, change: (round: TalkQuestion['rounds'][number]) => void) {
  const copy = structuredClone(mine);
  change(newestOf(copy));
  return copy;
}

const changed = { note: 'Changed between the talks' };

function given(other: TalkQuestion) {
  const round = newestOf(other);
  return { other: { answers: round.answers, answered: round.answered, label: LABEL } };
}

it.each(['choices', 'scales', 'ranking', 'points'] as const)(
  'compareTalks_WhenAskedTheSame_ShouldGiveTheOtherTalks (%s)',
  (kind) => {
    const mine = questionOf(kind);
    const other = theirs(mine, (round) => (round.answered = 7));
    expect(compareTalks(mine, other, LABEL)).toEqual(given(other));
  },
);

describe('compareTalks_WhenWordingDiffers_ShouldSayItChanged', () => {
  type Change = (answers: RoundAnswers) => void;
  const rows = (answers: RoundAnswers): { text: string }[] =>
    answers.kind === 'choices' ? answers.options : (answers as { rows: { text: string }[] }).rows;
  const rename: Change = (answers) => (rows(answers)[0].text += '!');
  const drop: Change = (answers) => void rows(answers).pop();
  const reorder: Change = (answers) => void rows(answers).reverse();

  it.each(['choices', 'scales', 'ranking', 'points'] as const)('the question (%s)', (kind) => {
    const mine = questionOf(kind);
    const other = theirs(mine, (round) => (round.question += '?'));
    expect(compareTalks(mine, other, LABEL)).toEqual(changed);
  });

  it.each([
    ['a row’s text', 'choices', rename],
    ['a row’s text', 'scales', rename],
    ['a row’s text', 'ranking', rename],
    ['a row’s text', 'points', rename],
    ['a row fewer', 'choices', drop],
    ['a row fewer', 'points', drop],
    ['the order of choices', 'choices', reorder],
    ['the order of rows', 'scales', reorder],
    ['min', 'scales', (a) => a.kind === 'scales' && (a.min -= 1)],
    ['max', 'scales', (a) => a.kind === 'scales' && (a.max += 1)],
    [
      'voting',
      'points',
      (a) => a.kind === 'points' && (a.voting = a.voting === 'points' ? 'quadratic' : 'points'),
    ],
    [
      'find',
      'ranking',
      (a) => a.kind === 'ranking' && (a.find = a.find === 'average' ? 'winner' : 'average'),
    ],
  ] satisfies [string, RoundAnswers['kind'], Change][])('%s (%s)', (_, kind, change) => {
    const mine = questionOf(kind);
    const other = theirs(mine, (round) => change(round.answers));
    expect(compareTalks(mine, other, LABEL)).toEqual(changed);
  });

  it('the kind', () => {
    const mine = questionOf('choices');
    const other = { ...questionOf('scales'), id: mine.id };
    const sameWords = theirs(other, (round) => (round.question = newestOf(mine).question));
    expect(compareTalks(mine, sameWords, LABEL)).toEqual(changed);
  });

  it('to a kind without bars', () => {
    const mine = questionOf('choices');
    const words = theirs(mine, (round) => (round.answers = newestOf(questionOf('words')).answers));
    expect(compareTalks(mine, words, LABEL)).toEqual(changed);
  });
});

it.each(['ranking', 'points'] as const)(
  'compareTalks_WhenTheRoomsOrderDiffers_ShouldStillCompare (%s)',
  (kind) => {
    const mine = questionOf(kind);
    const other = theirs(mine, (round) => (round.answers as { rows: unknown[] }).rows.reverse());
    expect(compareTalks(mine, other, LABEL)).toEqual(given(other));
  },
);

it('compareTalks_WhenTheOtherTalkLacksIt_ShouldSayWhen', () => {
  const notAsked = { note: `Not asked on ${LABEL}` };
  expect(compareTalks(questionOf('choices'), undefined, LABEL)).toEqual(notAsked);
  expect(compareTalks(questionOf('words'), undefined, LABEL)).toEqual(notAsked);
  // A quick poll is its own talk's.
  expect(
    compareTalks(
      talk.questions.find((each) => each.quick)!,
      undefined,
      LABEL,
    ),
  ).toEqual(notAsked);
});

it.each(['grid', 'guess', 'pin', 'words', 'texts', 'quiz', 'questions'] as const)(
  'compareTalks_WhenTheKindHasNoBars_ShouldSayThisTalkOnly (%s)',
  (kind) => {
    const mine = questionOf(kind);
    expect(compareTalks(mine, structuredClone(mine), LABEL)).toEqual({ note: 'This talk only' });
  },
);

it('compareTalks_WhenEitherTalkHadTwoRounds_ShouldCompareTheNewestOfEach', () => {
  const mine = questionOf('choices');
  const other = structuredClone(mine);
  const newest = newestOf(other);
  const earlier = { ...newestOf(questionOf('words')), number: 1 };
  other.rounds = [earlier, { ...newest, number: 2 }];
  expect(compareTalks(mine, other, LABEL)).toEqual(given(other));

  const asked = { ...mine, rounds: [earlier, newestOf(mine)] };
  expect(compareTalks(asked, other, LABEL)).toEqual(given(other));
});

it('compareTalks_WhenNobodyAnsweredInOneTalk_ShouldStillCompare', () => {
  const mine = questionOf('scales');
  const empty = theirs(mine, (round) => {
    round.answered = 0;
    if (round.answers.kind === 'scales') for (const row of round.answers.rows) row.average = null;
  });
  expect(compareTalks(mine, empty, LABEL)).toEqual(given(empty));
  expect(compareTalks(empty, mine, LABEL)).toEqual(given(mine));
});
