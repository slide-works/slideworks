import type { RankingResults, RunoffStep } from '../../../types';

// The first count and the last three are drawn.
const LAST_SHOWN = 3;

export type RunoffColumn = {
  // The count's 1-based number.
  count: number;
  step: RunoffStep;
  // The positions still in at this count, most votes first; level ones by average place, then written order.
  positions: number[];
};

export function runoffColumns(steps: RunoffStep[], rows: RankingResults['rows']) {
  const skipped = steps.length > LAST_SHOWN + 1 ? { from: 2, to: steps.length - LAST_SHOWN } : null;
  const columns: RunoffColumn[] = steps
    .map((step, index) => ({ count: index + 1, step }))
    .filter(({ count }) => skipped === null || count < skipped.from || count > skipped.to)
    .map(({ count, step }) => ({
      count,
      step,
      positions: step.votes
        .flatMap((votes, position) => (votes === null ? [] : [{ position, votes }]))
        .sort(
          (a, b) =>
            b.votes - a.votes ||
            (rows[a.position].average ?? 0) - (rows[b.position].average ?? 0) ||
            a.position - b.position,
        )
        .map(({ position }) => position),
    }));
  return { columns, skipped };
}
