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
      className="mx-4 flex items-start gap-1 rounded-xl border border-white/15 bg-white/5 pr-0 pl-3 text-[13px] leading-5"
    >
      {/* On touch the link's padding makes its box 44 px, and the margins take that room back, so the note is no taller
          than Close. The box reaches over the sentence and the gap below, neither a control; words never overlap. */}
      <p className="m-0 min-w-0 flex-1">
        <span className="block">This is the phone remote.</span>
        <Link
          to={`/decks/${id}/present?window=1`}
          className="relative text-[#8ea5ff] underline pointer-coarse:-my-3 pointer-coarse:block pointer-coarse:w-fit pointer-coarse:py-3"
        >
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
