import { usePollScreen, type PollScreen } from '../../slides/PollContext';
import type { Slots } from '../../slides/slots';
import type { QuestionAsk, QuestionResults } from '../types';

type QuestionLayout = QuestionResults['type'];

// Whether an ask and its results belong to a slide's slots as they are now: the same settings, range or picture, and
// every list of the results as long as the slide's texts.
type Belongs<L extends QuestionLayout> = (
  slots: Slots[L],
  ask: Extract<QuestionAsk, { type: L }>,
  results: Extract<QuestionResults, { type: L }>,
) => boolean;

const each = (length: number, ...lists: unknown[][]) =>
  lists.every((list) => list.length === length);

// One entry per question type: a new type adds its own here, or this doesn't compile.
const BELONGS: { [L in QuestionLayout]: Belongs<L> } = {
  scales: ({ statements, min = 1, max = 5 }, ask, { rows }) =>
    ask.min === min &&
    ask.max === max &&
    each(statements.length, rows) &&
    each(max - min + 1, ...rows.map((row) => row.counts)),
  ranking: ({ items, find = 'order' }, ask, { rows, order, runoff }) =>
    ask.find === find &&
    each(items.length, rows, order, ...(runoff?.counts.map((count) => count.votes) ?? [])),
  points: ({ options, voting = 'points' }, ask, { rows, order }) =>
    ask.voting === voting && each(options.length, rows, order),
  grid: ({ items }, _ask, { rows }) => each(items.length, rows),
  guess: ({ lowest, highest }, ask) => ask.lowest === lowest && ask.highest === highest,
  pin: ({ image }, ask) => ask.image.image === image.image,
};

// The live screen of a question's slide, for its frame and its footer note. The slide's slots and the presenter's view
// are read apart, so after an edit a slide can hold the results of the texts or settings it had before. Those results
// are left out, and a guess's real number with them, and the slide draws its empty rows until a view that fits arrives.
// A real number without results to check it against is left out too.
export function useQuestionScreen<L extends QuestionLayout>(
  layout: L,
  slots: Slots[L],
): PollScreen | null {
  const screen = usePollScreen();
  if (screen === null || (screen.results === undefined && screen.answer === undefined))
    return screen;
  const { ask, results } = screen;
  const belongs =
    results !== undefined &&
    ask?.type === layout &&
    results.type === layout &&
    (BELONGS[layout] as Belongs<L>)(
      slots,
      ask as Extract<QuestionAsk, { type: L }>,
      results as Extract<QuestionResults, { type: L }>,
    );
  return belongs ? screen : { ...screen, results: undefined, answer: undefined };
}
