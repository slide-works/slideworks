import { useId, useState, type FunctionComponent } from 'react';
import type { MoveNotice } from '../useMoves';
import { openTo } from './openTo';

export type SharedNoticeProps = {
  notice: MoveNotice;
  busy: boolean;
  error: string | null;
  undo(): void;
  dismiss(): void;
};

// Says that a move shared a deck, with Undo. The page places it: under the deck's row, and fixed to the bottom of a
// phone.
export const SharedNotice: FunctionComponent<SharedNoticeProps> = ({
  notice,
  busy,
  error,
  undo,
  dismiss,
}) => {
  const words = useId();
  const [undoAsked, setUndoAsked] = useState(false);
  // aria-disabled, not disabled: the button keeps the focus while the change is out, and after one that fails.
  const unlessBusy = (act: () => void) => () => {
    if (!busy) act();
  };

  return (
    <div
      role="status"
      data-testid="shared-notice"
      className="flex max-w-130 items-center gap-2.5 rounded-panel border border-l-3 border-edge-strong border-l-accent bg-panel px-3 py-2.5 text-meta text-ink-muted shadow-lg"
    >
      <div id={words} className="min-w-0 flex-1 wrap-anywhere">
        <p className="m-0 font-semibold text-ink">
          “{notice.deckTitle}” is now shared with {openTo(notice.newAccess)}
        </p>
        <p className="m-0">It’s inside “{notice.parentTitle}”.</p>
        {/* The page's alert reads it out. It is here too because that alert can be off the screen. */}
        {undoAsked && error !== null && (
          <p className="m-0 text-bad" aria-hidden="true" data-testid="shared-notice-error">
            {error}
          </p>
        )}
      </div>
      <button
        type="button"
        className="btn-primary max-md:min-h-11"
        aria-describedby={words}
        aria-disabled={busy}
        data-testid="shared-notice-undo"
        onClick={unlessBusy(() => {
          setUndoAsked(true);
          undo();
        })}
      >
        Undo
      </button>
      <button
        type="button"
        className="btn-ghost min-w-8 border-transparent px-1.5 max-md:min-h-11 max-md:min-w-11"
        aria-label="Dismiss"
        aria-describedby={words}
        aria-disabled={busy}
        data-testid="shared-notice-dismiss"
        onClick={unlessBusy(dismiss)}
      >
        ✕
      </button>
    </div>
  );
};
