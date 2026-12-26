import { describe, expect, it } from 'vitest';
import { readGuess } from './readGuess';

const ENGLISH = '1,234,567';
const GERMAN = '1.234.567';
const FRENCH = '1 234 567';

const read = (typed: string, marks = ENGLISH) => readGuess(typed, marks, 0, 9_999_999_999);

describe('a number as it is typed', () => {
  it.each([
    ['0', 0],
    ['007', 7],
    [' 42 ', 42],
    ['1,000', 1000],
    ['1 000', 1000],
    ['1 000', 1000],
    ['1 000', 1000],
    ['‏1000', 1000],
    ['1234567890', 1234567890],
    ['1,234,567,890', 1234567890],
    ['๑๒๓', 123],
    ['١٬٢٣٤', 1234],
    ['۴۵', 45],
    ['１２', 12],
  ])('reads %j as %i', (typed, value) => {
    expect(read(typed)).toEqual({ value, wrong: false });
  });

  it.each([
    [GERMAN, '1.000', 1000],
    [GERMAN, '1.234.567', 1234567],
    [FRENCH, '1 234', 1234],
    ['1’234’567', "1'000", 1000],
  ])('takes out the marks of a language that writes %j from %j', (marks, typed, value) => {
    expect(read(typed, marks)).toEqual({ value, wrong: false });
  });

  it.each([
    [ENGLISH, '1.5'],
    [ENGLISH, '1.000'],
    [ENGLISH, '1,5'],
    [ENGLISH, '1,00'],
    [ENGLISH, ',100'],
    [ENGLISH, '-1'],
    [ENGLISH, '+1'],
    [ENGLISH, '1e3'],
    [ENGLISH, 'ten'],
    [ENGLISH, '12a'],
    [GERMAN, '1,5'],
    [GERMAN, '1.5'],
    [GERMAN, '1,000'],
  ])('for %j does not take %j for a whole number', (marks, typed) => {
    expect(read(typed, marks)).toEqual({ value: null, wrong: true });
  });

  it.each(['', '   '])('says nothing is wrong with %j', (typed) => {
    expect(read(typed)).toEqual({ value: null, wrong: false });
  });

  it.each(['9', '501', '99999999999999999999'])('refuses %j outside 10 to 500', (typed) => {
    expect(readGuess(typed, ENGLISH, 10, 500)).toEqual({ value: null, wrong: true });
  });

  it.each(['10', '500'])('takes %j, an end of the range', (typed) => {
    expect(readGuess(typed, ENGLISH, 10, 500).value).toBe(Number(typed));
  });
});
