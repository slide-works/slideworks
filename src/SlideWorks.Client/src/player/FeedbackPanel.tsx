import { FeedbackThreadList } from '../feedback/FeedbackThreadList';
import type { UseFeedbackResult } from '../feedback/useFeedback';

type Props = {
  id: string;
  feedback: UseFeedbackResult;
  slide: number;
};

// The reviewer's feedback on the slide showing (SW-2070 D2), opened from the control bar. Always light, whatever the
// deck's look, so it reads as no part of the presentation. Beside the stage and as tall as it, or half the screen under
// the control bar; the threads scroll inside it, so the stage keeps its size however many there are. Someone who uses
// this panel never approves or rejects here, so canEdit is false.
export function FeedbackPanel({ id, feedback, slide }: Props) {
  const threads = feedback.slides?.find((s) => s.slide === slide)?.threads ?? [];

  return (
    <section
      id={id}
      data-testid="player-feedback-panel"
      aria-label="Feedback on this slide"
      className="order-1 flex h-[50dvh] shrink-0 flex-col border-edge bg-panel font-sans text-ink border-t beside:order-none beside:border-t-0 beside:h-auto beside:w-[22.5rem] beside:border-l print:hidden"
    >
      <h2 className="shrink-0 px-4 pt-3 pb-2 text-[15px] font-semibold">Feedback on this slide</h2>
      {feedback.error !== null && (
        <p
          data-testid="player-feedback-panel-error"
          role="alert"
          className="mx-4 mb-2 shrink-0 rounded-md bg-bad-soft px-3 py-2 text-meta text-bad"
        >
          {feedback.error}
        </p>
      )}
      {/* Keyed by slide: another slide starts at its first thread, and a comment half written stays off it. */}
      <FeedbackThreadList
        key={slide}
        fill
        threads={threads}
        canEdit={false}
        onCreate={(body) => void feedback.create(slide, body)}
        onReply={(threadId, body) => void feedback.reply(threadId, body)}
        onApprove={(threadId) => void feedback.approve(threadId)}
        onReject={(threadId, reason) => void feedback.reject(threadId, reason)}
        onReopen={(threadId) => void feedback.reopen(threadId)}
      />
    </section>
  );
}
