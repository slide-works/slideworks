import { createElement, type ReactNode } from 'react';
import type { BarRow } from '../Bars';
import type { Other, RoundAnswers } from '../types';
import { percentOf } from '../words';

// The four kinds of answers that are drawn as bars.
export type BarAnswers = Extract<
  RoundAnswers,
  { kind: 'choices' | 'scales' | 'ranking' | 'points' }
>;

// The other talk's round of one of those kinds.
export type BarOther = { [K in BarAnswers['kind']]: Other<K> }[BarAnswers['kind']];

// A row's number before it has words: what stands out, what follows it, and how far the bar goes. Null where nobody
// answered the row.
type Figure = { strong: string; rest: string; share: number } | null;

const NO_ANSWERS = 'No answers';

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
// As the slides write a scale's and a ranking's average.
const oneDecimal = new Intl.NumberFormat('en', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

// Each row of a round's answers as its text and figure, in the order they came.
function figuresOf(answers: BarAnswers, answered: number): { text: string; figure: Figure }[] {
  switch (answers.kind) {
    case 'choices':
      return answers.options.map(({ text, count }) => {
        const percent = percentOf(count, answered);
        const figure =
          answered > 0
            ? { strong: `${percent}%`, rest: ` · ${whole.format(count)}`, share: percent / 100 }
            : null;
        return { text, figure };
      });
    case 'scales': {
      const { min, max } = answers;
      return answers.rows.map(({ text, average }) => ({
        text,
        figure:
          average === null
            ? null
            : {
                strong: oneDecimal.format(average),
                rest: ` of ${max}`,
                share: (average - min) / (max - min),
              },
      }));
    }
    case 'ranking': {
      // Full for an item everyone put first, empty for one everyone put last, as on the slide.
      const items = answers.rows.length;
      return answers.rows.map(({ text, average }) => ({
        text,
        figure:
          average === null
            ? null
            : {
                strong: oneDecimal.format(average),
                rest: ' avg',
                share: (items - average) / (items - 1),
              },
      }));
    }
    case 'points': {
      // Quadratic voting shows the votes, with the most of this talk filling the track.
      const quadratic = answers.voting === 'quadratic';
      const full = quadratic ? Math.max(1, ...answers.rows.map((row) => row.total)) : 100;
      return answers.rows.map(({ text, average, total }) => {
        if (average === null) return { text, figure: null };
        const number = quadratic ? total : average;
        const rest = quadratic ? ' votes' : ' avg';
        return { text, figure: { strong: whole.format(number), rest, share: number / full } };
      });
    }
  }
}

// What the other talk's line says of a row, after its day.
function otherWords(answers: BarAnswers, figure: Figure): string {
  if (figure === null) return 'no answers';
  // A choice is compared by its percent, and a scale by its average alone.
  if (answers.kind === 'choices' || answers.kind === 'scales') return figure.strong;
  return figure.strong + figure.rest;
}

const valueOf = (figure: Figure): ReactNode =>
  figure === null
    ? NO_ANSWERS
    : [createElement('b', { key: 'strong' }, figure.strong), figure.rest];

// The place stays on the left of an Arabic item too: a <bdi> takes its own direction and leaves the label's alone.
const placed = (place: number, text: string): ReactNode => [
  `${place}. `,
  createElement('bdi', { key: 'text' }, text),
];

// The rows of Bars for a round's answers (SW-12 K9), each beside the row of the same text in the other talk (K10).
export function barsOf(answers: BarAnswers, answered: number, other?: BarOther): BarRow[] {
  const theirs = other ? figuresOf(other.answers, other.answered) : [];
  return figuresOf(answers, answered).map(({ text, figure }, index) => {
    const match = theirs.find((row) => row.text === text);
    return {
      key: String(index),
      // An item nobody ranked has no place.
      label: answers.kind === 'ranking' && figure ? placed(index + 1, text) : text,
      value: valueOf(figure),
      share: figure?.share ?? null,
      other:
        other && match
          ? {
              text: `${other.label}: ${otherWords(other.answers, match.figure)}`,
              share: match.figure?.share ?? null,
            }
          : undefined,
    };
  });
}
