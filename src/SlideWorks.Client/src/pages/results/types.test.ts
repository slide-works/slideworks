import { describe, expect, it } from 'vitest';
import { answerPage, talk, talkList } from '../../test-support/fixtures/talkResults';
import { type AnswerKind, ROUND_TYPES } from './types';

// A record, so that a kind added to the types and not here is a type error.
const KINDS: Record<AnswerKind, true> = {
  choices: true,
  scales: true,
  ranking: true,
  points: true,
  guess: true,
  grid: true,
  pin: true,
  words: true,
  texts: true,
  quiz: true,
  questions: true,
};
const rounds = talk.questions.flatMap((question) => question.rounds);

describe('talk-results.json', () => {
  it('has every type and kind, and no other', () => {
    expect([...new Set(rounds.map((round) => round.type))].sort()).toEqual([...ROUND_TYPES].sort());
    expect([...new Set(rounds.map((round) => round.answers.kind))].sort()).toEqual(
      Object.keys(KINDS).sort(),
    );
  });

  it('has pairs and dots of the right length', () => {
    const grids = rounds.flatMap((r) => (r.answers.kind === 'grid' ? [r.answers] : []));
    const pins = rounds.flatMap((r) => (r.answers.kind === 'pin' ? [r.answers] : []));
    expect(grids.flatMap((g) => [g.x, g.y]).map((pair) => pair.length)).toEqual([2, 2]);
    expect(pins.flatMap((p) => p.dots).length).toBeGreaterThan(0);
    expect(pins.flatMap((p) => p.dots).filter((dot) => dot.length !== 3)).toEqual([]);
  });

  it('knows the values of the other literal unions', () => {
    const values = rounds.flatMap(({ answers }) => {
      if (answers.kind === 'ranking') return [answers.find];
      if (answers.kind === 'points') return [answers.voting];
      if (answers.kind === 'pin') return [answers.busiest?.region];
      return [];
    });
    expect(values).toEqual(['average', 'points', 'middle']);
  });

  it('lists the talk and pages its texts', () => {
    expect(talkList.talks[0].id).toBe(talk.id);
    expect(answerPage.answers).toHaveLength(20);
    expect(answerPage.next).toBeNull();
  });
});
