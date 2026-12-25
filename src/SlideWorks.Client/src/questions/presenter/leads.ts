// The one line that sums up a question's results in the presenter's panel (SW-10, C9), where a poll has its bars.
import type { PollControlView, PollPhase } from '../../polls/types';
import type { QuestionAsk, QuestionResults } from '../types';

// The line in order: fixed words, and the texts it names, which the panel may cut short.
export type LeadPart = string | { text: string };

type Context = { ask: QuestionAsk; texts: string[]; phase: PollPhase };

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
  // TODO: the line of a grid, a guess and a pin replaces these.
  grid: () => null,
  guess: () => null,
  pin: () => null,
};

// Null on a poll, and on a question nobody has answered.
export function leadOf({ ask, results, options, phase }: PollControlView): LeadPart[] | null {
  if (ask === undefined || results === undefined) return null;
  const lead = LEADS[results.type] as (
    results: QuestionResults,
    context: Context,
  ) => LeadPart[] | null;
  return lead(results, { ask, texts: options, phase });
}
