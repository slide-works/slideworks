import { grouped } from '../../questions/presenter/questionWords';
import type { PollControlView } from '../../polls/types';

// What the strip says of the answers: the words, which may be a long typed answer, and the figure after them.
export type LeadingResult = { words: string; figure: string };

const NAMED_TIE = 40;

export function leadingResult({
  answered,
  options,
  counts,
  ask,
  results,
}: PollControlView): LeadingResult {
  const none = { words: 'No answers yet', figure: '' };
  if (answered === 0) return none;
  if (ask?.type === 'scales' && results?.type === 'scales') {
    const { average } = results.rows[0];
    return average === null
      ? none
      : { words: 'Average', figure: `${average.toFixed(1)} of ${ask.max}` };
  }
  if (results?.type === 'guess')
    return results.middle === null
      ? none
      : { words: 'Middle answer', figure: grouped(results.middle) };
  const most = Math.max(0, ...counts);
  if (most === 0) return none;
  const leaders = options.filter((_, position) => counts[position] === most);
  const share = `${Math.min(100, Math.round((most / answered) * 100))}%`;
  if (leaders.length === 1) return { words: leaders[0], figure: share };
  // Two short answers are named; longer ones would push each other out of sight.
  const named = leaders.join(' and ');
  const words =
    leaders.length === 2 && named.length <= NAMED_TIE ? named : `${leaders.length} answers tied`;
  return { words, figure: `${share} each` };
}
