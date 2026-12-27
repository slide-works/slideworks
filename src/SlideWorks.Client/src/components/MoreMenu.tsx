import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

export type MoreMenuItem = {
  label: string;
  testId: string;
  // A destruction, drawn in the bad colour.
  danger?: boolean;
  disabled?: boolean;
  onSelect(): void;
};

const ITEM =
  'flex min-h-11 w-full cursor-pointer items-center rounded-md px-2.5 text-left text-meta hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-50';

// The ⋯ button and its menu, both named `label`. Opening focuses the first item; Up, Down, Home and End move between them; Esc goes back to
// the button, and a click or Tab outside closes it.
export function MoreMenu({
  testId,
  items,
  label = 'More',
  toggleClassName = '',
}: {
  testId: string;
  items: MoreMenuItem[];
  label?: string;
  toggleClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Drawn in the top layer, so no scroll box around it can cut it off: from the button's right edge, under it, or over
  // it when there is no room below, and always inside the screen.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    menu.showPopover();
    const place = () => {
      const button = toggleRef.current!.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = menu;
      const right = document.documentElement.clientWidth - 8;
      const bottom = window.innerHeight - 8;
      const below = button.bottom + 4;
      const top = below + height <= bottom ? below : Math.min(button.top - 4, bottom) - height;
      menu.style.left = `${Math.max(8, Math.min(button.right, right) - width)}px`;
      menu.style.top = `${Math.max(8, top)}px`;
    };
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector('button')?.focus();
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
      return;
    }
    const buttons = [
      ...(menuRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []),
    ];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const to = {
      ArrowDown: (at + 1) % buttons.length,
      ArrowUp: (at <= 0 ? buttons.length : at) - 1,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    buttons[to]?.focus();
  };

  return (
    <div
      ref={rootRef}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (next instanceof Node && !rootRef.current?.contains(next)) setOpen(false);
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className={`btn-ghost ${toggleClassName}`}
        aria-label={label}
        data-testid={testId}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        ⋯
      </button>
      {open && (
        <div
          ref={menuRef}
          popover="manual"
          role="menu"
          aria-label={label}
          className="fixed inset-auto m-0 grid w-44 max-w-[calc(100vw-1rem)] gap-0.5 rounded-panel border border-edge bg-panel p-1.5 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.testId}
              type="button"
              role="menuitem"
              data-testid={item.testId}
              className={`${ITEM} ${item.danger ? 'text-bad' : 'text-ink'}`}
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                toggleRef.current?.focus();
                item.onSelect();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
