import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

// The bar with Save that stays at the foot of a phone or tablet screen while there are changes. `children` are its
// buttons. The page gets as much room under it as the bar is high, wherever in the page it is rendered, so it never
// covers the last field. It is over the page and under the app's header, whose open menu reaches down to it. A field
// being typed in where the bar comes up is moved clear of it.
export function UnsavedBar({
  show,
  text,
  tone = 'plain',
  quiet = false,
  children,
}: {
  show: boolean;
  text: string;
  tone?: 'plain' | 'bad';
  // Something else on the page already announces the text.
  quiet?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    // Hidden on a wide screen, the bar is 0 high and leaves no room.
    const makeRoom = () => {
      const room = bar.offsetHeight > 0 ? `${bar.offsetHeight}px` : '';
      document.body.style.paddingBottom = room;
      // A field the keyboard moves to scrolls clear of the bar.
      document.documentElement.style.scrollPaddingBottom = room;
    };
    const observer = new ResizeObserver(makeRoom);
    observer.observe(bar, { box: 'border-box' });
    makeRoom();
    return () => {
      observer.disconnect();
      document.body.style.paddingBottom = '';
      document.documentElement.style.scrollPaddingBottom = '';
    };
  }, [show]);

  // The first change brings the bar, which can land on the field being typed in: the page moves it clear, by no more
  // than the bar's own height, so a long box doesn't jump. One render after the bar, so that the rest of the screen (a
  // title row that now says the changes aren't saved) has changed too: moving before that leaves the field covered.
  const [up, setUp] = useState(false);
  useEffect(() => queueMicrotask(() => setUp(show)), [show]);
  useEffect(() => {
    const field = document.activeElement;
    if (!up || ref.current?.contains(field)) return;
    if (!field?.matches('input, textarea, select') && !field?.closest('form')) return;
    // What the bar takes, 0 while it isn't shown.
    const room = ref.current?.offsetHeight ?? 0;
    // The scrolling element's height is the screen's, with or without a doctype.
    const screen = (document.scrollingElement ?? document.documentElement).clientHeight;
    const covered = field.getBoundingClientRect().bottom - (screen - room);
    if (covered > 0) window.scrollBy(0, Math.min(covered, room));
  }, [up]);

  if (!show) return null;
  return (
    <div
      ref={ref}
      role={tone === 'bad' ? 'alert' : 'status'}
      aria-live={quiet ? 'off' : undefined}
      data-testid="unsaved-bar"
      className="fixed inset-x-0 bottom-0 z-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-edge bg-panel px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden"
    >
      <span
        className={`min-w-0 text-meta font-medium wrap-anywhere ${tone === 'bad' ? 'text-bad' : 'text-ink'}`}
      >
        {text}
      </span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
