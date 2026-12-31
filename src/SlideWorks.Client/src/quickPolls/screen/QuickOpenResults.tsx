import type { RoomEvent } from '../../openResponses/useOpenResponse';
import type { PollScreen } from '../../slides/PollContext';
import { QUICK_SCREEN_TEST_IDS as IDS } from './testIds';

export type QuickOpenResultsProps = {
  // phase, number (the round) and answered (how many guests are in the round).
  screen: PollScreen;
  // preset ('cloud' or 'text'), small and question ('' when none was typed).
  quick: NonNullable<PollScreen['quick']>;
  // The words or answers, hidden ones left out.
  results: RoomEvent;
};

// TODO: a stub. The words or the answers, in the big form and the small one, replace it.
export function QuickOpenResults({ quick, results }: QuickOpenResultsProps) {
  return (
    <section data-testid={quick.small ? IDS.small : IDS.card} data-kind={results.type}>
      {quick.question}
    </section>
  );
}
