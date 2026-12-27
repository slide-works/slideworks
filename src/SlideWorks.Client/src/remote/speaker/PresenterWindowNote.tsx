import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';

// The note at the top of a phone remote that was reached from the presenter window (C6). It lives in the history
// entry's state, so a reload keeps it until Close clears that.
export function PresenterWindowNote({ onClosed }: { onClosed(): void }) {
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  if ((location.state as { presenterWindow?: boolean } | null)?.presenterWindow !== true)
    return null;

  const close = () => {
    onClosed();
    void navigate(`${location.pathname}${location.search}${location.hash}`, {
      replace: true,
      state: null,
    });
  };

  return (
    <div
      data-testid="presenter-window-note"
      className="mx-4 flex items-start gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-1 text-sm"
    >
      <p className="m-0 min-w-0 flex-1 py-2">
        This is the phone remote.{' '}
        <Link to={`/decks/${id}/present?window=1`} className="tap text-[#8ea5ff] underline">
          Open the presenter window instead
        </Link>
      </p>
      <button
        type="button"
        aria-label="Close"
        className="tap shrink-0 px-2 text-xl leading-none text-slate-300"
        onClick={close}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
