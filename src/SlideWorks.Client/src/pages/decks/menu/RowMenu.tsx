import { useEffect, useLayoutEffect, useRef } from 'react';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';
import { DeleteSection } from '../families/DeleteSection';
import { InsideSection } from '../families/InsideSection';
import { FolderSection } from '../folders/FolderSection';
import type { Moves } from '../useMoves';

type RowMenuProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  moves: Moves;
  open: boolean;
  onOpen(open: boolean): void;
  // Closes after a section has done its work: the page finds the row again, which may have moved.
  close(): void;
  reload(): Promise<void>;
  onDelete(): void;
};

const FOCUSABLE =
  'select:not(:disabled), input:not(:disabled), button:not(:disabled), textarea:not(:disabled), a[href]';

// The ⋯ button and its popover. Not a menu, because it holds a select and a text field. It is drawn in the top layer,
// so the table's scroll box can't cut it off, and stays where it is in the page for Tab.
export function RowMenu({ deck, library, moves, open, onOpen, ...actions }: RowMenuProps) {
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const label = `Group ${deck.title}`;

  // Under the button, or over it when there is no room below, and always inside the screen.
  useLayoutEffect(() => {
    const popover = panel.current;
    if (!open || !popover) return;
    popover.showPopover();
    const place = () => {
      const button = toggle.current!.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = popover;
      const right = document.documentElement.clientWidth - 8;
      const bottom = window.innerHeight - 8;
      const below = button.bottom + 4;
      const top = below + height <= bottom ? below : Math.min(button.top - 4, bottom) - height;
      popover.style.left = `${Math.max(8, Math.min(button.right, right) - width)}px`;
      popover.style.top = `${Math.max(8, top)}px`;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(popover);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      resized.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const first = panel.current?.querySelector<HTMLElement>(FOCUSABLE) ?? panel.current;
    first?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) onOpen(false);
    };
    // On the document: a control that goes disabled while a change is out drops the focus to the body.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      onOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpen]);

  return (
    <div
      ref={root}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (open && next instanceof Node && !root.current?.contains(next)) onOpen(false);
      }}
    >
      <button
        ref={toggle}
        type="button"
        className="btn-ghost min-w-8 border-transparent px-1.5 py-1"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid="row-menu-toggle"
        onClick={() => onOpen(!open)}
      >
        ⋯
      </button>
      {open && (
        <div
          ref={panel}
          popover="manual"
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          data-testid="row-menu"
          className="fixed inset-auto m-0 max-h-[calc(100dvh-1rem)] w-60 max-w-[calc(100vw-1rem)] overflow-auto rounded-panel border border-edge-strong bg-panel p-2 text-left text-meta text-ink shadow-lg"
        >
          <div className="grid gap-2">
            <FolderSection
              deck={deck}
              library={library}
              moves={moves}
              close={actions.close}
              reload={actions.reload}
            />
            {(deck.own || deck.canTakeOut) && (
              <InsideSection deck={deck} library={library} moves={moves} close={actions.close} />
            )}
            {deck.own && (
              <DeleteSection
                deck={deck}
                library={library}
                close={actions.close}
                onDelete={actions.onDelete}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
