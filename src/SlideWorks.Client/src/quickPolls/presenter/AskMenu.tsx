import { QUICK_POLL_TEST_IDS } from '../testIds';

// The presenter window's Ask the room menu (SW-619 C7), a sheet on a tablet. Mounted only while open. The page closes
// it on Esc and once it can't start a poll (so a started one closes it), turns the window's other keys off, and puts
// focus back on the button. It draws useQuickPoll's error while open; the page does otherwise.
// Its root keeps QUICK_POLL_TEST_IDS.menu.
// TODO: mounts only; the presets replace this.
export function AskMenu({ deckId }: { deckId: string; tablet: boolean; onClose(): void }) {
  return <div data-testid={QUICK_POLL_TEST_IDS.menu} data-deck-id={deckId} />;
}
