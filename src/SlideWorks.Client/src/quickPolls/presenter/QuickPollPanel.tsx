import { QUICK_POLL_TEST_IDS } from '../testIds';

// The presenter window's quick poll panel (SW-619 C7), in the poll panel's place while useQuickPoll has a control.
// Its root keeps QUICK_POLL_TEST_IDS.panel.
// TODO: mounts only; the panel replaces this.
export function QuickPollPanel({ deckId }: { deckId: string }) {
  return <section data-testid={QUICK_POLL_TEST_IDS.panel} data-deck-id={deckId} tabIndex={-1} />;
}
