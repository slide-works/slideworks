import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { SLIDE_DIALOG_TEST_IDS as IDS } from './testIds';

// The slide dialog's split Present button: it starts the player at the open slide and names it, and its menu adds a
// start from slide 1. At slide 1, or while a talk is live (the player then follows the room), it just says Present.
export function SlidePresent({
  playUrl,
  number,
  live,
}: {
  playUrl: string;
  number: number;
  live: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);
  const from = number > 1 && !live;
  const here = from ? `${playUrl}#${number}` : playUrl;

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    function closeOnOutsidePointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  // Esc closes the open menu and goes no further, so the dialog stays.
  function closeOnEscape(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      arrowRef.current?.focus();
    }
  }

  function closeOnFocusLeaving(event: FocusEvent) {
    const next = event.relatedTarget;
    if (next instanceof Node && !rootRef.current?.contains(next)) setOpen(false);
  }

  const item = 'grid rounded-panel px-2.5 py-2 text-ink no-underline hover:bg-panel-2';
  const hint = <span className="text-xs text-ink-muted">The player in this tab.</span>;

  return (
    <div
      ref={rootRef}
      className="relative min-w-0"
      onKeyDown={closeOnEscape}
      onBlur={closeOnFocusLeaving}
    >
      <div className="flex items-stretch gap-px">
        <Link
          to={here}
          data-testid={IDS.present}
          className="btn-primary min-w-0 rounded-r-none no-underline"
        >
          {/* Cut short rather than wrapped, so the dialog's title row keeps its height on every slide. */}
          <span className="truncate">{from ? `▶ Present from slide ${number}` : '▶ Present'}</span>
        </Link>
        <button
          ref={arrowRef}
          type="button"
          data-testid={IDS.presentMenu}
          aria-label="More ways to present"
          aria-haspopup="menu"
          aria-expanded={open}
          className="btn-primary rounded-l-none px-2"
          onClick={() => setOpen((value) => !value)}
        >
          ▾
        </button>
      </div>
      {open && (
        <div
          role="menu"
          aria-label="More ways to present"
          className="absolute right-0 z-10 mt-2 grid w-64 gap-0.5 rounded-panel border border-edge bg-panel p-1.5 shadow-lg max-sm:fixed max-sm:inset-x-2 max-sm:bottom-2 max-sm:w-auto max-sm:max-h-[calc(100dvh-1rem)] max-sm:overflow-y-auto"
        >
          <Link
            ref={firstItemRef}
            role="menuitem"
            to={here}
            data-testid={IDS.presentHere}
            className={item}
          >
            <b className="text-meta">{from ? `Present from slide ${number}` : 'Present'}</b>
            {hint}
          </Link>
          {from && (
            <Link role="menuitem" to={playUrl} data-testid={IDS.presentFirst} className={item}>
              <b className="text-meta">Present from slide 1</b>
              {hint}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
