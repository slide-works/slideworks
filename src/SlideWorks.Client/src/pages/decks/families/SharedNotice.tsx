import { useId, type FunctionComponent } from 'react';
import { openTo } from '../../../components/sharing/openTo';
import type { MoveNotice } from '../useMoves';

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
  // aria-disabled, not disabled: the button keeps the focus while the change is out, and after one that fails.
  const unlessBusy = (act: () => void) => () => {
    if (!busy) act();
  };

  return (
    <div
      role="status"
      data-testid="shared-notice"
      className="flex max-w-130 items-center gap-2.5 max-md:max-h-[60dvh] max-md:flex-col max-md:items-stretch rounded-panel border border-l-3 border-edge-strong border-l-accent bg-panel px-3 py-2.5 text-meta text-ink-muted shadow-lg"
    >
      {/* On a phone the buttons go under the words, which scroll when large text makes them tall. */}
      <div
        id={words}
        data-testid="shared-notice-words"
        className="min-w-0 wrap-anywhere max-md:min-h-0 max-md:overflow-y-auto md:flex-1"
      >
        <p className="m-0 font-semibold text-ink">
          “{notice.deckTitle}” is now shared with {openTo(notice.newAccess)}
        </p>
        <p className="m-0">It’s inside “{notice.parentTitle}”.</p>
        {/* Why Undo failed. No alert of its own: the notice is a status, so it is read out from here. */}
        {error !== null && (
          <p className="m-0 text-bad" data-testid="shared-notice-error">
            {error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          className="btn-primary max-md:min-h-11"
          aria-describedby={words}
          aria-disabled={busy}
          data-testid="shared-notice-undo"
          onClick={unlessBusy(undo)}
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
    </div>
  );
};
