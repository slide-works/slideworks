import { createElement, Fragment, type ComponentProps, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pollSlidePercentTestId } from '../../../polls/testIds';
import { PollLayout } from '../../../slides/layouts/PollLayout';
import { PollScreenFixture } from '../../../slides/PollScreenFixture';
import { SlideNumberContext } from '../../../slides/slideNumber';
import { LAYOUT_SLOTS } from '../../../test-support/fixtures/layoutSlots';
import { pollControlView } from '../../../test-support/fixtures/pollStates';
import type { BarRow } from '../Bars';
import type { PointsAnswers, RankingAnswers } from '../types';
import { barsOf, type BarAnswers, type BarOther } from './bars';

const textOf = (node: ReactNode) =>
  renderToStaticMarkup(createElement(Fragment, null, node)).replace(/<[^>]+>/g, '');

const drawn = (rows: BarRow[]) =>
  rows.map((row) => [textOf(row.label), textOf(row.value), row.share]);

// The percent the poll slide itself shows for the first option.
function bigScreenPercent(count: number, answered: number): string {
  const slide = createElement(SlideNumberContext, {
    value: 4,
    children: createElement(PollLayout, {
      slots: LAYOUT_SLOTS.poll,
    } as ComponentProps<typeof PollLayout>),
  });
  const html = renderToStaticMarkup(
    createElement(PollScreenFixture, {
      control: pollControlView('closed', { answered, counts: [count, 0, 0, 0] }),
      children: slide,
    }),
  );
  const page = new DOMParser().parseFromString(html, 'text/html');
  return page.querySelector(`[data-testid="${pollSlidePercentTestId(0)}"]`)!.textContent;
}

const other = (answers: BarAnswers, answered = 10) =>
  ({ answers, answered, label: '10 Dec' }) as BarOther;

const choices = (...counts: number[]): BarAnswers => ({
  kind: 'choices',
  options: counts.map((count, i) => ({ text: `Option ${i + 1}`, count })),
});

const ranking = (rows: [string, number | null][]): RankingAnswers => ({
  kind: 'ranking',
  find: 'average',
  rows: rows.map(([text, average]) => ({ text, average })),
});

const points = (
  rows: [string, number | null, number][],
  voting: 'points' | 'quadratic' = 'points',
): PointsAnswers => ({
  kind: 'points',
  voting,
  rows: rows.map(([text, average, total]) => ({ text, average, total })),
});

it('barsOf_WhenChoices_ShouldRoundAsTheBigScreen', () => {
  // 23 of 40 is 57.5%, which a float holds a hair under, so both say 57% where 57.5 rounded by hand would be 58%.
  const bigScreen = bigScreenPercent(23, 40);

  const [row] = barsOf(choices(23), 40);

  expect(bigScreen).toBe('57%');
  expect(textOf(row.value)).toBe(`${bigScreen} · 23`);
  expect(row.share).toBe(0.57);
});

it('lets several picks add up to more than everyone', () => {
  expect(drawn(barsOf(choices(8, 4), 10))).toEqual([
    ['Option 1', '80% · 8', 0.8],
    ['Option 2', '40% · 4', 0.4],
  ]);
});

it('keeps all of 12 options', () => {
  const rows = barsOf(choices(12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1), 78);

  expect(rows).toHaveLength(12);
  expect(new Set(rows.map((row) => row.key)).size).toBe(12);
});

it.each([
  [1, 5, 2.4, '2.4 of 5', 0.35],
  [0, 10, 7, '7.0 of 10', 0.7],
])('puts a scale from %i to %i between its ends', (min, max, average, words, share) => {
  const [row] = barsOf({ kind: 'scales', min, max, rows: [{ text: 'Fast', average }] }, 3);

  expect(textOf(row.value)).toBe(words);
  expect(row.share).toBeCloseTo(share);
});

it('numbers a ranking and fills each bar by its average place', () => {
  expect(
    drawn(
      barsOf(
        ranking([
          ['Wait', 1.25],
          ['Tests', 1.75],
        ]),
        4,
      ),
    ),
  ).toEqual([
    ['1. Wait', '1.3 avg', 0.75],
    ['2. Tests', '1.8 avg', 0.25],
  ]);
});

it('draws a ranking that one person sent', () => {
  expect(
    drawn(
      barsOf(
        ranking([
          ['Wait', 1],
          ['Tests', 2],
        ]),
        1,
      ),
    ),
  ).toEqual([
    ['1. Wait', '1.0 avg', 1],
    ['2. Tests', '2.0 avg', 0],
  ]);
});

it('gives points a share of 100, and quadratic votes a share of the most', () => {
  expect(drawn(barsOf(points([['Docs', 45.6, 1300]]), 29))).toEqual([['Docs', '46 avg', 0.456]]);
  expect(
    drawn(
      barsOf(
        points(
          [
            ['Docs', 3, 34],
            ['Tests', 1, 17],
          ],
          'quadratic',
        ),
        12,
      ),
    ),
  ).toEqual([
    ['Docs', '34 votes', 1],
    ['Tests', '17 votes', 0.5],
  ]);
});

describe('barsOf_WhenAverageIsNull_ShouldHaveNoBar', () => {
  it.each<[string, BarAnswers]>([
    ['scales', { kind: 'scales', min: 1, max: 5, rows: [{ text: 'A', average: null }] }],
    ['ranking', ranking([['A', null]])],
    ['points', points([['A', null, 0]])],
    ['quadratic points', points([['A', null, 0]], 'quadratic')],
  ])('%s', (_, answers) => {
    const [row] = barsOf(answers, 0);

    expect(row.share).toBeNull();
    expect(textOf(row.value)).toBe('No answers');
    // No place either: nobody gave it one.
    expect(textOf(row.label)).toBe('A');
  });

  it('and choices that nobody answered', () => {
    expect(barsOf(choices(0, 0), 0).map((row) => row.share)).toEqual([null, null]);
  });
});

describe('barsOf_WhenCompared_ShouldMatchRowsByText', () => {
  it('a ranking whose order changed', () => {
    const now = ranking([
      ['Wait', 1.5],
      ['Tests', 2.5],
      ['Steps', 2],
    ]);
    const then = ranking([
      ['Steps', 1],
      ['Tests', 2],
      ['Wait', 3],
    ]);

    expect(barsOf(now, 5, other(then)).map((row) => row.other)).toEqual([
      { text: '10 Dec: 3.0 avg', share: 0 },
      { text: '10 Dec: 2.0 avg', share: 0.5 },
      { text: '10 Dec: 1.0 avg', share: 1 },
    ]);
  });

  it('points whose order changed', () => {
    const now = points([
      ['Reviews', 60, 600],
      ['Docs', 40, 400],
    ]);
    const then = points([
      ['Docs', 70, 700],
      ['Reviews', 30, 300],
    ]);

    expect(barsOf(now, 10, other(then)).map((row) => row.other)).toEqual([
      { text: '10 Dec: 30 avg', share: 0.3 },
      { text: '10 Dec: 70 avg', share: 0.7 },
    ]);
  });
});

it('says the other talk by its percent, against those who answered there', () => {
  const [row] = barsOf(choices(14), 38, other(choices(7), 26));

  expect(row.other).toEqual({ text: '10 Dec: 27%', share: 0.27 });
});

it('scales each talk of quadratic votes by its own most', () => {
  const rows = barsOf(
    points([['Docs', 2, 20]], 'quadratic'),
    10,
    other(points([['Docs', 5, 50]], 'quadratic')),
  );

  expect([rows[0].share, rows[0].other?.share]).toEqual([1, 1]);
});

it('says when the other talk had no answers', () => {
  const [row] = barsOf(choices(3), 5, other(choices(0), 0));

  expect(row.other).toEqual({ text: '10 Dec: no answers', share: null });
});
