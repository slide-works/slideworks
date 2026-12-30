import { useLayoutEffect, useRef } from 'react';
import { FeedbackComposer } from './FeedbackComposer';
import { FeedbackThreadRow } from './FeedbackThreadRow';
import { FEEDBACK_LIST_TEST_IDS, FEEDBACK_NEW_COMPOSER_TEST_IDS } from './testIds';
import type { FeedbackThread } from './useFeedback';

export type FeedbackThreadListProps = {
  threads: FeedbackThread[];
  canEdit: boolean;
  // Fills a flex column of a set height: the threads scroll between what is above them and the composer, which stays at
  // the foot. Without it the list is as long as its threads.
  fill?: boolean;
  onCreate: (body: string) => void;
  onReply: (threadId: string, body: string) => void;
  onApprove: (threadId: string) => void;
  onReject: (threadId: string, reason?: string) => void;
  onReopen: (threadId: string) => void;
};

// One slide's feedback (SW-2070): its threads, each a FeedbackThreadRow, and the composer for a new top-level thread.
// Shows "No feedback yet." when there are none. Plain props only — no `useParams`, no page-level providers: the deck
// page's author panel and the player's panel pick the threads for the slide they're showing and their own `canEdit`.
export function FeedbackThreadList({
  threads,
  canEdit,
  fill = false,
  onCreate,
  onReply,
  onApprove,
  onReject,
  onReopen,
}: FeedbackThreadListProps) {
  const scroller = useRef<HTMLDivElement>(null);
  // A new thread goes last, so once the reader's own arrives the list scrolls to it.
  const posted = useRef(false);
  useLayoutEffect(() => {
    if (!posted.current || !scroller.current) return;
    posted.current = false;
    scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [threads.length]);

  const create = (body: string) => {
    posted.current = fill;
    onCreate(body);
  };

  return (
    <section
      data-testid={FEEDBACK_LIST_TEST_IDS.list}
      aria-label="Feedback"
      className={fill ? 'flex min-h-0 flex-1 flex-col' : 'grid gap-3'}
    >
      <div
        ref={scroller}
        data-testid={FEEDBACK_LIST_TEST_IDS.scroller}
        className={
          fill ? 'relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3' : undefined
        }
      >
        {threads.length === 0 ? (
          <p data-testid={FEEDBACK_LIST_TEST_IDS.empty} className="py-1.5 text-meta text-ink-muted">
            No feedback yet.
          </p>
        ) : (
          <ul data-testid={FEEDBACK_LIST_TEST_IDS.rows} className="grid gap-2">
            {threads.map((thread) => (
              <FeedbackThreadRow
                key={thread.id}
                thread={thread}
                canEdit={canEdit}
                onReply={onReply}
                onApprove={onApprove}
                onReject={onReject}
                onReopen={onReopen}
              />
            ))}
          </ul>
        )}
      </div>
      <div className={fill ? 'shrink-0 border-t border-edge px-4 py-3' : undefined}>
        <FeedbackComposer
          label="New feedback"
          placeholder="What would you change on this slide?"
          submitLabel="Add feedback"
          fieldTestId={FEEDBACK_NEW_COMPOSER_TEST_IDS.field}
          submitTestId={FEEDBACK_NEW_COMPOSER_TEST_IDS.submit}
          onSubmit={create}
          pinned={fill}
        />
      </div>
    </section>
  );
}
