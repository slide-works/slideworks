import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { usePhone } from '../platform/usePhone';

// The line that offers the other page when a foldable opens or closes during a talk (SW-2027). Nothing moves by itself.

type Other = 'window' | 'remote';

// True while a screen that was a phone as the page opened is one no longer (to the window), or the other way round (to
// the remote). Call it where the page opens.
export function useFoldChange(to: Other) {
  const phone = usePhone();
  const [openedPhone] = useState(phone);
  return to === 'window' ? openedPhone && !phone : !openedPhone && phone;
}

const NOT_TYPED = ['button', 'checkbox', 'color', 'file', 'radio', 'range', 'reset', 'submit'];

const isTextField = (element: Element | null) =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement && !NOT_TYPED.includes(element.type)) ||
  (element instanceof HTMLElement && element.isContentEditable);

// A keyboard makes the page lower, which looks like folding. It takes a moment to close after the field loses the focus.
const KEYBOARD_CLOSE_MS = 500;

function useTyping() {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement));
  useEffect(() => {
    let later = 0;
    const read = () => {
      window.clearTimeout(later);
      if (isTextField(document.activeElement)) setTyping(true);
      else
        later = window.setTimeout(
          () => setTyping(isTextField(document.activeElement)),
          KEYBOARD_CLOSE_MS,
        );
    };
    document.addEventListener('focusin', read);
    document.addEventListener('focusout', read);
    return () => {
      window.clearTimeout(later);
      document.removeEventListener('focusin', read);
      document.removeEventListener('focusout', read);
    };
  }, []);
  return typing;
}

type Props = {
  to: Other;
  changed: boolean;
  // The talk is live on this page. Without that the other page would only say it is joining.
  connected: boolean;
  // The line went away while it had the focus.
  onLostFocus(): void;
};

// It takes no room: the page puts it where it lies over the top of the slide.
export function FoldSwitchBar({ to, changed, connected, onLostFocus }: Props) {
  const typing = useTyping();
  // Close counts for this change only.
  const [closed, setClosed] = useState(false);
  if (closed && !changed) setClosed(false);

  // The live region is always there, so the line is announced as it appears.
  return (
    <div aria-live="polite" className="absolute inset-x-0 top-0 z-20">
      {changed && connected && !closed && !typing && (
        <Line to={to} onClose={() => setClosed(true)} onLostFocus={onLostFocus} />
      )}
    </div>
  );
}

function Line({
  to,
  onClose,
  onLostFocus,
}: Pick<Props, 'to' | 'onLostFocus'> & { onClose(): void }) {
  const { id = '' } = useParams();
  const line = useRef<HTMLDivElement>(null);
  const lost = useRef(onLostFocus);
  useLayoutEffect(() => {
    lost.current = onLostFocus;
  });
  useLayoutEffect(() => {
    const element = line.current!;
    return () => {
      if (element.contains(document.activeElement)) lost.current();
    };
  }, []);

  return (
    <div
      ref={line}
      data-testid="fold-switch"
      className="mx-[16px] flex items-center gap-1 rounded-xl border border-white/15 bg-slate-900 pl-[12px] text-[0.8125rem] leading-5 text-slate-100 shadow-lg shadow-black/50"
    >
      {/* A replace, so Back doesn't go between the two pages. */}
      <Link
        replace
        to={to === 'window' ? `/decks/${id}/present?window=1` : `/remote/${id}`}
        className="flex min-h-11 min-w-0 flex-1 items-center text-[#8ea5ff] underline"
      >
        {to === 'window' ? 'Open the presenter window' : 'Use the phone remote'}
      </Link>
      <button
        type="button"
        aria-label="Close"
        className="min-h-[44px] min-w-[44px] shrink-0 text-xl leading-none text-slate-300"
        onClick={onClose}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
