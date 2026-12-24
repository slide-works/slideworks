import type { PollScreen } from '../../slides/PollContext';
import type { QuestionResults } from '../types';

// The results a question slide draws, or null for every text in written order with empty tracks (C7): no live data, a
// round not open yet, nobody answered, or results the room can't see.
export function seenResults<T extends QuestionResults['type']>(
  screen: PollScreen | null,
  type: T,
): Extract<QuestionResults, { type: T }> | null {
  if (screen === null || screen.phase === 'draft' || screen.answered === 0) return null;
  const { results } = screen;
  return results?.type === type ? (results as Extract<QuestionResults, { type: T }>) : null;
}
