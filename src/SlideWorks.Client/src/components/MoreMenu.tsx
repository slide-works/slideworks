import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

export type MoreMenuItem = {
  label: string;
  testId: string;
  // A destruction, drawn in the bad colour.
  danger?: boolean;
  disabled?: boolean;
  // With `href` the item is a download link, not a button.
  href?: string;
  ariaLabel?: string;
  onSelect?(): void;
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

  // The menu hangs from the button's right edge, and is moved back in when the button sits too close to a side.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!open || !menu) return;
    const keepOnScreen = () => {
      menu.style.translate = '';
      const { left, right } = menu.getBoundingClientRect();
      const fromRight = Math.min(0, document.documentElement.clientWidth - 8 - right);
      menu.style.translate = `${Math.max(8 - left, fromRight)}px`;
    };
    keepOnScreen();
    window.addEventListener('resize', keepOnScreen);
    return () => window.removeEventListener('resize', keepOnScreen);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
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
    // A link follows Enter by itself; a menu item takes Space too.
    if (event.key === ' ' && document.activeElement instanceof HTMLAnchorElement) {
      event.preventDefault();
      document.activeElement.click();
      return;
    }
    const buttons = [
      ...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []),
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
      className="relative"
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
          role="menu"
          aria-label={label}
          className="absolute right-0 z-20 mt-1 grid w-44 max-w-[calc(100vw-1rem)] gap-0.5 rounded-panel border border-edge bg-panel p-1.5 shadow-lg"
        >
          {items.map((item) => {
            const Item = item.href === undefined ? 'button' : 'a';
            return (
              <Item
                key={item.testId}
                {...(item.href === undefined
                  ? { type: 'button' as const, disabled: item.disabled }
                  : { href: item.href, download: true })}
                role="menuitem"
                aria-label={item.ariaLabel}
                data-testid={item.testId}
                className={`${ITEM} no-underline ${item.danger ? 'text-bad' : 'text-ink'}`}
                onClick={() => {
                  setOpen(false);
                  toggleRef.current?.focus();
                  item.onSelect?.();
                }}
              >
                {item.label}
              </Item>
            );
          })}
        </div>
      )}
    </div>
  );
}
