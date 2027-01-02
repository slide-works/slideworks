// What a question's card shows of the talk it is compared with (SW-12 K10). All of that contract's rules are here.
import type { Other, RoundAnswers, TalkQuestion } from '../types';

export type Compared = { other?: Other; note?: string };

// Only these are drawn with a second bar.
const WITH_BARS: ReadonlySet<RoundAnswers['kind']> = new Set([
  'choices',
  'scales',
  'ranking',
  'points',
]);

// `theirs` is the other talk's question with the same id, when it has one; `label` is that talk's startedOn. The newest
// round of each is compared.
export function compareTalks(
  question: TalkQuestion,
  theirs: TalkQuestion | undefined,
  label: string,
): Compared {
  if (!theirs) return { note: `Not asked on ${label}` };
  const mine = question.rounds[question.rounds.length - 1];
  const other = theirs.rounds[theirs.rounds.length - 1];
  if (!WITH_BARS.has(mine.answers.kind)) return { note: 'This talk only' };
  if (mine.question !== other.question || !askedAlike(mine.answers, other.answers))
    return { note: 'Changed between the talks' };
  return { other: { answers: other.answers, answered: other.answered, label } };
}

// Rows are matched by their text, so what must be the same is the texts and whatever changes what a number means.
function askedAlike(mine: RoundAnswers, other: RoundAnswers): boolean {
  switch (mine.kind) {
    case 'choices':
      return other.kind === 'choices' && sameTexts(mine.options, other.options);
    case 'scales':
      return (
        other.kind === 'scales' &&
        mine.min === other.min &&
        mine.max === other.max &&
        sameTexts(mine.rows, other.rows)
      );
    // The rows of these two come in the room's order, so theirs may differ.
    case 'ranking':
      return (
        other.kind === 'ranking' &&
        mine.find === other.find &&
        sameTexts(byText(mine.rows), byText(other.rows))
      );
    case 'points':
      return (
        other.kind === 'points' &&
        mine.voting === other.voting &&
        sameTexts(byText(mine.rows), byText(other.rows))
      );
    default:
      return false;
  }
}

type Row = { text: string };

const byText = (rows: Row[]) =>
  [...rows].sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0));

const sameTexts = (mine: Row[], other: Row[]) =>
  mine.length === other.length && mine.every((row, i) => row.text === other[i].text);
