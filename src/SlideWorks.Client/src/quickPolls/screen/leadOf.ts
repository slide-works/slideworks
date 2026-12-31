import type { PollScreen } from '../../slides/PollContext';
import { percentOf, written } from './words';

// The small card's result: what leads, and its share apart, so that a long answer is cut and the share never is.
export function leadOf(
  screen: PollScreen,
  quick: NonNullable<PollScreen['quick']>,
): { name: string; share?: string } {
  const { counts, answered, results } = screen;
  const none = { name: 'No answers yet' };
  if (counts === null) return { name: 'Results hidden' };
  if (answered === 0) return none;
  if (results?.type === 'scales') {
    const average = results.rows[0]?.average ?? null;
    const max = screen.ask?.type === 'scales' ? screen.ask.max : 5;
    return average === null ? none : { name: `${average.toFixed(1)} of ${max}` };
  }
  if (results?.type === 'guess')
    return results.middle === null ? none : { name: `Middle ${written(results.middle)}` };
  const most = Math.max(0, ...counts);
  const leaders = quick.options.filter((_, position) => counts[position] === most);
  const share = `${percentOf(most, answered)}%`;
  // Naming the first of a tie would say it leads.
  return leaders.length === 1 ? { name: leaders[0], share } : { name: `Tie at ${share}` };
}
