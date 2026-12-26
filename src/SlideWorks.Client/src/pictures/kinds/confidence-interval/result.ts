import type { ConfidenceIntervalData } from '../confidence-interval';

export type Result = 'better' | 'worse' | 'none';

export const RESULT_WORDS: Record<Result, string> = {
  better: 'Better',
  worse: 'Worse',
  none: 'No clear change',
};

// What the interval says (D6, D13), from the numbers as sent and never as written: only a range wholly on one side of 0 is
// a result, and one that ends exactly on 0 is not.
export function resultOf(
  { low, high }: { low: number; high: number },
  better: ConfidenceIntervalData['better'],
): Result {
  if (low > 0) return better === 'up' ? 'better' : 'worse';
  if (high < 0) return better === 'down' ? 'better' : 'worse';
  return 'none';
}
