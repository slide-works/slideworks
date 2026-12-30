import { useFeedback } from '../feedback/useFeedback';
import { FeedbackPanel } from '../player/FeedbackPanel';

// The player's feedback panel with the deck's feedback, as the player gives it, with no player around it.
export function FeedbackPanelHarness({ deckId, slide }: { deckId: string; slide: number }) {
  return <FeedbackPanel id="panel" feedback={useFeedback(deckId)} slide={slide} />;
}
