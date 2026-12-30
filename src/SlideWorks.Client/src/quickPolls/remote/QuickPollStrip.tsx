import { QUICK_POLL_TEST_IDS } from '../testIds';

// The phone remote's quick poll strip (SW-619 C7), in the poll strip's place while useQuickPoll has a control. It sits
// in the strips' row, which is disabled while another phone has control.
// Its root keeps QUICK_POLL_TEST_IDS.strip.
// TODO: mounts only; the strip replaces this.
export function QuickPollStrip({ deckId }: { deckId: string }) {
  return <section data-testid={QUICK_POLL_TEST_IDS.strip} data-deck-id={deckId} />;
}
