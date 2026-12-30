import { QUICK_POLL_TEST_IDS } from '../testIds';

// The phone remote's Ask the room sheet (SW-619 C7). Mounted only while open. The page closes it on Esc, once it can't
// start a poll (so a started one closes it) and when another phone takes control, and puts focus back on the button.
// It draws useQuickPoll's error while open; the page does otherwise.
// Its root keeps QUICK_POLL_TEST_IDS.sheet.
// TODO: mounts only; the presets replace this.
export function AskSheet({ deckId }: { deckId: string; onClose(): void }) {
  return <div data-testid={QUICK_POLL_TEST_IDS.sheet} data-deck-id={deckId} />;
}
