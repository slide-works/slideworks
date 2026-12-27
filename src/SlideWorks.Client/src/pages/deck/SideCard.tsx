import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';

type SideCardProps = {
  // The card's address on the page: /decks/{id}#{anchor} opens it.
  anchor: string;
  name: string;
  children: ReactNode;
};

// A card of the deck page's side column. Below lg it is closed to one row with its name, which is the card's heading
// there (the card's own is hidden); from lg it is always open and there is no row. A closed card is only hidden, so a
// choice not yet saved and a save still running are kept. An error that appears in it, a # link to it or to something in
// it, or focus on something in it, opens it.
export function SideCard({ anchor, name, children }: SideCardProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { hash, key } = useLocation();

  // Each error opens the card once: one that stays on screen doesn't undo a later close.
  useEffect(() => {
    const element = body.current!;
    const seen = new WeakSet<Element>();
    const openOnNewError = () => {
      for (const alert of element.querySelectorAll('[role="alert"]')) {
        if (seen.has(alert)) continue;
        seen.add(alert);
        setOpen(true);
      }
    };
    const observer = new MutationObserver(openOnNewError);
    // The role can also come to an element that is already there.
    observer.observe(element, { childList: true, subtree: true, attributeFilter: ['role'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (hash === '') return;
    // A frame later, when what the card drew with the page is there.
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1));
      if (!target || !root.current?.contains(target)) return;
      flushSync(() => setOpen(true));
      target.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [hash, key]);

  return (
    <div ref={root} id={anchor} className="grid grid-cols-1 gap-2">
      <h2 className="grid grid-cols-1 text-base font-semibold text-ink lg:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((value) => !value)}
          className="panel flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-left"
        >
          {name}
          <span aria-hidden>{open ? '▴' : '▾'}</span>
        </button>
      </h2>
      <div
        ref={body}
        id={bodyId}
        // Open from the moment it is used, so a screen that narrows below lg does not shut it on the person.
        onFocus={() => setOpen(true)}
        className={`grid grid-cols-1 *:min-w-0 max-lg:[&_h2]:hidden ${open ? '' : 'max-lg:hidden'}`}
      >
        {children}
      </div>
    </div>
  );
}
