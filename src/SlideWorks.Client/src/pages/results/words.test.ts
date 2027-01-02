import { describe, expect, it } from 'vitest';
import { ROUND_TYPES } from './types';
import {
  cardSubline,
  cardTitle,
  hiddenLine,
  leftOutLine,
  percentOf,
  roundLabel,
  typeWord,
} from './words';

describe('words', () => {
  it('wordsOf_WhenOneOrMore_ShouldSayItRight', () => {
    expect([hiddenLine(1, 'answers'), hiddenLine(2, 'answers')]).toEqual([
      '1 hidden answer left out',
      '2 hidden answers left out',
    ]);
    expect([hiddenLine(1, 'words'), hiddenLine(2, 'words')]).toEqual([
      '1 hidden word left out',
      '2 hidden words left out',
    ]);
    expect([hiddenLine(1, 'questions'), hiddenLine(2, 'questions')]).toEqual([
      '1 hidden question left out',
      '2 hidden questions left out',
    ]);
    expect([leftOutLine(1), leftOutLine(2)]).toEqual([
      "1 talk with no answers isn't listed.",
      "2 talks with no answers aren't listed.",
    ]);
    expect([roundLabel(1), roundLabel(2)]).toEqual(['Round 1', 'Round 2']);
    const poll = { quick: false, slide: 3 };
    expect(cardSubline(poll, { type: 'poll', answered: 1 }, 1)).toBe(
      'Poll · slide 3 · 1 of 1 answered',
    );
    expect(cardSubline(poll, { type: 'poll', answered: 38 }, 42)).toBe(
      'Poll · slide 3 · 38 of 42 answered',
    );
    expect(cardSubline(poll, { type: 'quiz', answered: 1 }, 42)).toBe('Quiz · slide 3 · 1 played');
    expect(cardSubline(poll, { type: 'quiz', answered: 31 }, 42)).toBe(
      'Quiz · slide 3 · 31 played',
    );
    expect(cardSubline(poll, { type: 'qa', answered: 1 }, 42)).toBe('Q&A · slide 3 · 1 asked');
    expect(cardSubline(poll, { type: 'qa', answered: 9 }, 42)).toBe('Q&A · slide 3 · 9 asked');
  });

  it('names a quick poll by where it was asked, and leaves out a deleted slide', () => {
    expect(cardSubline({ quick: true, slide: 11 }, { type: 'poll', answered: 34 }, 42)).toBe(
      'Quick poll · asked on slide 11 · 34 of 42 answered',
    );
    expect(cardSubline({ quick: false, slide: null }, { type: 'grid', answered: 28 }, 42)).toBe(
      '2×2 grid · 28 of 42 answered',
    );
  });

  it('stands in for an empty question', () => {
    expect(cardTitle('Why?', 4)).toBe('Why?');
    expect(cardTitle('', 4)).toBe('Question on slide 4');
    expect(cardTitle('', null)).toBe('A question');
  });

  it('has a word for every type', () => {
    expect(ROUND_TYPES.map(typeWord)).toEqual([
      'Poll',
      'Scales',
      'Ranking',
      '100 points',
      '2×2 grid',
      'Guess the number',
      'Pin on image',
      'Word cloud',
      'Open text',
      'Quiz',
      'Q&A',
    ]);
  });

  it('rounds a percentage as the poll slide does', () => {
    expect([percentOf(14, 38), percentOf(1, 8), percentOf(0, 0)]).toEqual([37, 13, 0]);
  });
});
