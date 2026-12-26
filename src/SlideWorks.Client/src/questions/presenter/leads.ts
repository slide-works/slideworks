// The one line that sums up a question's results in the presenter's panel (SW-10, C9), where a poll has its bars.
import type { PollControlView, PollPhase } from '../../polls/types';
import type { PinRegion } from '../slides/texts';
import { grouped } from './questionWords';
import type { QuestionAsk, QuestionResults } from '../types';

// The line in order: fixed words, and the texts it names, which the panel may cut short.
export type LeadPart = string | { text: string };

type Context = {
  ask: QuestionAsk;
  texts: string[];
  phase: PollPhase;
  answered: number;
  // A guess's real number. The presenter reads it from the start; this line is never on a screen the room sees.
  answer: number | undefined;
};

// The nine parts of a picture. The presenter is English only, so these aren't the slide's translated words.
const REGIONS: Readonly<Record<PinRegion, string>> = {
  topLeft: 'top left',
  top: 'top',
  topRight: 'top right',
  left: 'left',
  middle: 'middle',
  right: 'right',
  bottomLeft: 'bottom left',
  bottom: 'bottom',
  bottomRight: 'bottom right',
};

type Leads = {
  [T in QuestionResults['type']]: (
    results: Extract<QuestionResults, { type: T }>,
    context: Context,
  ) => LeadPart[] | null;
};

const LEADS: Leads = {
  scales: ({ rows }, { texts }) => {
    // Averages arrive rounded, so two that read the same may differ. The counts don't: every statement has the same
    // number of answers, so the sums of step × count compare as the exact averages would, in whole numbers.
    let lowest: { position: number; average: number; sum: number } | null = null;
    for (const [position, { average, counts }] of rows.entries()) {
      const sum = counts.reduce((total, count, step) => total + step * count, 0);
      // Strictly lower, so a tie keeps the one written first.
      if (average !== null && (lowest === null || sum < lowest.sum))
        lowest = { position, average, sum };
    }
    if (lowest === null) return null;
    return ['Lowest: ', { text: texts[lowest.position] }, `, ${lowest.average.toFixed(1)}`];
  },
  ranking: ({ order, runoff }, { texts, phase }) => {
    if (order.length === 0) return null;
    if (runoff === null)
      return ['First: ', { text: texts[order[0]] }, ', then ', { text: texts[order[1]] }];
    if (runoff.winner === null) return null;
    // While the round is open the winner can still change.
    const label = phase === 'closed' ? 'Winner: ' : 'Winner so far: ';
    return [label, { text: texts[runoff.winner] }];
  },
  points: ({ rows, order }, { ask, texts }) => {
    const first = order[0];
    const { average, total } = rows[first];
    if (average === null) return null;
    const quadratic = ask.type === 'points' && ask.voting === 'quadratic';
    return [
      quadratic ? 'Most votes: ' : 'Most points: ',
      { text: texts[first] },
      // Points are shown as whole numbers; votes are a count already.
      `, ${quadratic ? total : Math.round(average)}`,
    ];
  },
  // The idea furthest towards the high end of each axis, under that end's label: y first, as C9 reads.
  grid: ({ rows }, { ask, texts }) => {
    if (ask.type !== 'grid') return null;
    // Strictly higher, so a tie keeps the one written first. An idea nobody placed has no row.
    const highest = (axis: 'x' | 'y') =>
      rows.reduce<number | null>((best, row, position) => {
        if (row === null) return best;
        return best === null || row[axis] > rows[best]![axis] ? position : best;
      }, null);
    const up = highest('y');
    const across = highest('x');
    if (up === null || across === null) return null;
    return [
      { text: ask.y[1] },
      ': ',
      { text: texts[up] },
      '. ',
      { text: ask.x[1] },
      ': ',
      { text: texts[across] },
      '.',
    ];
  },
  guess: ({ middle }, { answer }) => {
    if (middle === null) return null;
    const guessed = `Middle guess ${grouped(middle)}.`;
    if (answer === undefined) return [guessed];
    // Two sentences, so that large numbers go on two lines.
    return [`${guessed} `, `The real number is ${grouped(answer)}.`];
  },
  pin: ({ busiest }, { answered }) => {
    if (busiest === null) return null;
    const pins = answered === 1 ? 'pin' : 'pins';
    return [
      `Busiest spot: ${REGIONS[busiest.region]}, ${grouped(busiest.count)} of ${grouped(answered)} ${pins}.`,
    ];
  },
};

// Null on a poll, and on a question nobody has answered.
export function leadOf(control: PollControlView): LeadPart[] | null {
  const { ask, results, options, phase, answered, settings } = control;
  if (ask === undefined || results === undefined) return null;
  const lead = LEADS[results.type] as (
    results: QuestionResults,
    context: Context,
  ) => LeadPart[] | null;
  return lead(results, { ask, texts: options, phase, answered, answer: settings.answer });
}
