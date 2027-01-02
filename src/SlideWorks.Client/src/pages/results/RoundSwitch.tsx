import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkRound } from './types';
import { roundLabel } from './words';

// Which round of a question its card shows.
export function RoundSwitch({
  rounds,
  shown,
  labelledBy,
  onPick,
}: {
  rounds: TalkRound[];
  shown: string;
  // The card's title: one card's switch is then told from another's.
  labelledBy: string;
  onPick: (roundId: string) => void;
}) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      data-testid={IDS.rounds}
      className="flex max-w-full flex-wrap self-start overflow-hidden rounded-panel border border-edge-strong"
    >
      {rounds.map((round) => (
        <button
          key={round.id}
          type="button"
          data-testid={IDS.round}
          aria-pressed={round.id === shown}
          className="tap px-3 py-1 text-meta text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent-dark"
          onClick={() => onPick(round.id)}
        >
          {roundLabel(round.number)}
        </button>
      ))}
    </div>
  );
}
