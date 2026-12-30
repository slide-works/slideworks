import { FeedbackThreadList } from '../../../feedback/FeedbackThreadList';
import { useFeedback } from '../../../feedback/useFeedback';

export type AuthorFeedbackPanelProps = {
  deckId: string;
  // The open slide's number: only its own threads show here.
  slide: number;
  canEdit: boolean;
};

// The author's feedback panel for the open slide (SW-2070 D1), rendered by SlideDetails under the speaker notes. A
// thin wrapper: it reads and writes through useFeedback itself and passes the result into src/feedback/*'s shared
// FeedbackThreadList, the same component the viewer panel (SW-2088) reuses unchanged. Only mounted while a slide's
// dialog is open, so useFeedback's own live subscription (one JoinDeck per subscribeToDeck caller, not deduplicated
// per deck) joins the deck again only for as long as that is true, not for the page's whole lifetime — DeckPage's own
// slide-list badge reads the same route directly instead (see openFeedbackCounts), rather than through this hook.
export function AuthorFeedbackPanel({ deckId, slide, canEdit }: AuthorFeedbackPanelProps) {
  const feedback = useFeedback(deckId);
  const threads = feedback.slides?.find((entry) => entry.slide === slide)?.threads ?? [];

  return (
    <section className="panel grid grid-cols-1 gap-3 p-4">
      <h4 className="text-[15px] font-semibold text-ink">Feedback on this slide</h4>
      {feedback.error && (
        <p data-testid="author-feedback-error" className="text-meta text-bad">
          {feedback.error}
        </p>
      )}
      <FeedbackThreadList
        threads={threads}
        canEdit={canEdit}
        onCreate={(body) => void feedback.create(slide, body)}
        onReply={(threadId, body) => void feedback.reply(threadId, body)}
        onApprove={(threadId) => void feedback.approve(threadId)}
        onReject={(threadId, reason) => void feedback.reject(threadId, reason)}
        onReopen={(threadId) => void feedback.reopen(threadId)}
      />
    </section>
  );
}
