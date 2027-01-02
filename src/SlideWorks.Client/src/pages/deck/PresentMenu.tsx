import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { downloadFile } from '../../api/downloadFile';
import type { DeckPageView } from '../../api/types';
import { usePhone } from '../../platform/usePhone';
import { PhoneConnectDialog } from '../../presentation/PhoneConnectDialog';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import { MIRRORED_NOTES_WARNING } from '../../presentation/presenter/mirrorWarning';
import { countUse } from '../../usage/usage';

const ITEM = 'flex items-start gap-2.5 rounded-panel px-2.5 py-2 text-ink hover:bg-panel-2';

// The tile in front of a menu item. It says nothing the item's name doesn't.
function ItemIcon({ children }: { children: ReactNode }) {
  return (
    <span
      data-testid="present-menu-icon"
      aria-hidden="true"
      className="grid size-8 shrink-0 place-items-center rounded-lg bg-panel-2 text-accent"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="size-4"
      >
        {children}
      </svg>
    </span>
  );
}

// The split Present button. ▶ Present opens the player as it always did. For anyone who can edit (owner or write) the arrow opens
// four ways to present (PNG 03): the player, the presenter view, the phone remote and the PDF download. A phone gets
// three (C6): the presenter view and the QR code give way to using that phone as the remote. Opening the
// menu moves focus to its first item; Escape closes it and returns focus to the arrow; a click outside or tabbing out
// closes it. While the PDF is being made the menu stays open: those three ways to close it do nothing until it ends.
export function PresentMenu({ view }: { view: DeckPageView }) {
  const navigate = useNavigate();
  const phone = usePhone();
  const tablet = usePresenterTablet() !== null;
  const [open, setOpen] = useState(false);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLButtonElement>(null);
  const firstItemRef = useRef<HTMLAnchorElement>(null);
  const pdfRef = useRef<HTMLButtonElement>(null);
  const [pdfRunning, setPdfRunning] = useState(false);
  const pdfRunningRef = useRef(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // The menu closes as the dialog opens, so the dialog's own focus restore finds nothing to return to: when the
  // dialog closes, focus goes back to the arrow.
  const phoneWasOpen = useRef(false);
  useEffect(() => {
    if (phoneWasOpen.current && !phoneOpen) arrowRef.current?.focus();
    phoneWasOpen.current = phoneOpen;
  }, [phoneOpen]);

  useEffect(() => {
    if (!open) return;
    firstItemRef.current?.focus();
    function closeOnOutsidePointer(event: PointerEvent) {
      if (pdfRunningRef.current) return;
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  function closeOnEscape(event: KeyboardEvent) {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      if (pdfRunningRef.current) return;
      setOpen(false);
      arrowRef.current?.focus();
    }
  }

  // Up, Down, Home and End move between the items, as a menu's arrows do; Tab still leaves it.
  function moveInMenu(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at <= 0 ? items.length : at) - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    items[to]?.focus();
  }

  function closeOnFocusLeaving(event: FocusEvent) {
    if (pdfRunningRef.current) return;
    const next = event.relatedTarget;
    if (next instanceof Node && !rootRef.current?.contains(next)) setOpen(false);
  }

  // The audience window opens in the same click handler as the navigation: that is the only reliable way past a
  // popup blocker (D10). A tablet gets no audience window: the presenter window takes this tab.
  function startPresenterView() {
    setOpen(false);
    if (!tablet) window.open(`/d/${view.id}/${view.slug}?present`, `sw-audience-${view.id}`);
    navigate(`/decks/${view.id}/present`);
  }

  // The menu stays open while the PDF is made. aria-disabled (not disabled) keeps focus on the item; clicks are ignored
  // meanwhile. Success closes the menu and returns focus to the arrow; failure shows the error under the item.
  async function downloadPdf() {
    if (pdfRunningRef.current) return;
    pdfRunningRef.current = true;
    setPdfRunning(true);
    setPdfError(null);
    try {
      await downloadFile(`/api/decks/${view.id}/pdf`, `${view.slug}.pdf`);
      countUse('deck.exported', { format: 'pdf' });
      setOpen(false);
      arrowRef.current?.focus();
    } catch (error) {
      setPdfError(error instanceof Error ? error.message : String(error));
      pdfRef.current?.focus();
    } finally {
      pdfRunningRef.current = false;
      setPdfRunning(false);
    }
  }

  const present = (
    <Link to={view.playUrl} data-testid="deck-present" className="btn-primary no-underline">
      ▶ Present
    </Link>
  );
  if (!view.canEdit) return present;

  return (
    <div ref={rootRef} className="relative" onKeyDown={closeOnEscape} onBlur={closeOnFocusLeaving}>
      <div className="flex items-stretch gap-px">
        <Link
          to={view.playUrl}
          data-testid="deck-present"
          className="btn-primary rounded-r-none no-underline"
        >
          ▶ Present
        </Link>
        <button
          ref={arrowRef}
          type="button"
          data-testid="present-menu"
          aria-label="More ways to present"
          aria-haspopup="menu"
          aria-expanded={open}
          className="btn-primary rounded-l-none px-2 pointer-coarse:min-w-11"
          onClick={() => {
            if (pdfRunningRef.current) return;
            setPdfError(null);
            setOpen((value) => !value);
          }}
        >
          ▾
        </button>
      </div>
      {open && (
        <div
          role="menu"
          aria-label="More ways to present"
          onKeyDown={moveInMenu}
          className="absolute right-0 z-10 mt-2 grid w-72 gap-0.5 rounded-panel border border-edge bg-panel p-1.5 shadow-lg max-sm:fixed max-sm:inset-x-2 max-sm:bottom-2 max-sm:w-auto max-sm:max-h-[calc(100dvh-1rem)] max-sm:overflow-y-auto"
        >
          <Link
            ref={firstItemRef}
            role="menuitem"
            to={view.playUrl}
            data-testid="present-menu-player"
            className={`${ITEM} no-underline`}
          >
            <ItemIcon>
              <path d="M8 6l10 6-10 6z" />
            </ItemIcon>
            <span className="grid">
              <b className="text-meta">Present</b>
              <span className="text-xs text-ink-muted">The player in this tab.</span>
            </span>
          </Link>
          {phone ? (
            <Link
              role="menuitem"
              to={`/remote/${view.id}`}
              state={{ presenterWindow: true }}
              data-testid="present-menu-this-phone"
              className={`${ITEM} no-underline`}
            >
              <ItemIcon>
                <path d="M7 3h10v18H7zM11 18h2" />
              </ItemIcon>
              <span className="grid">
                <b className="text-meta">Use this phone as the remote</b>
                <span className="text-xs text-ink-muted">Your notes, and Next and Previous.</span>
              </span>
            </Link>
          ) : (
            <button
              type="button"
              role="menuitem"
              data-testid="present-menu-presenter-view"
              className={`${ITEM} text-left`}
              onClick={startPresenterView}
            >
              <ItemIcon>
                <path d="M3 5h12v9H3zM11 14v4h10v-8h-6" />
              </ItemIcon>
              <span className="grid">
                <b className="text-meta">Presenter view</b>
                <span className="text-xs text-ink-muted">
                  Notes, next slide and timer here.{' '}
                  {tablet
                    ? MIRRORED_NOTES_WARNING
                    : 'Opens the audience window to drag onto the projector.'}
                </span>
              </span>
            </button>
          )}
          <div role="separator" className="my-1 border-t border-edge" />
          {!phone && (
            <button
              type="button"
              role="menuitem"
              data-testid="present-menu-phone"
              className={`${ITEM} text-left`}
              onClick={() => {
                setOpen(false);
                setPhoneOpen(true);
              }}
            >
              <ItemIcon>
                <path d="M7 3h10v18H7zM11 18h2" />
              </ItemIcon>
              <span className="grid">
                <b className="text-meta">Control from your phone</b>
                <span className="text-xs text-ink-muted">
                  Shows a QR code that opens the remote.
                </span>
              </span>
            </button>
          )}
          <button
            ref={pdfRef}
            type="button"
            role="menuitem"
            data-testid="present-menu-pdf"
            aria-label={`Download PDF of ${view.title}`}
            aria-disabled={pdfRunning}
            className={`${ITEM} text-left`}
            onClick={downloadPdf}
          >
            <ItemIcon>
              <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
            </ItemIcon>
            <span className="grid">
              <b className="text-meta">Download PDF</b>
              <span className="text-xs text-ink-muted">
                {pdfRunning
                  ? 'Making the PDF…'
                  : "One page per slide, every reveal shown, with the last talk's results."}
              </span>
            </span>
          </button>
          <p role="status" className="sr-only">
            {pdfRunning ? 'Making the PDF…' : ''}
          </p>
          {pdfError !== null && (
            <p
              role="alert"
              data-testid="present-menu-pdf-error"
              className="px-2.5 pb-1 text-xs text-bad"
            >
              {pdfError}
            </p>
          )}
        </div>
      )}
      <PhoneConnectDialog
        remoteUrl={`${window.location.origin}/remote?deck=${view.id}`}
        open={phoneOpen}
        onClose={() => setPhoneOpen(false)}
      />
    </div>
  );
}
