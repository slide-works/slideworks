import { useLayoutEffect, useRef, type ReactNode } from 'react';

// The bar with Save that stays at the foot of a phone or tablet screen while there are changes. `children` are its
// buttons. The page gets as much room under it as the bar is high, wherever in the page it is rendered, so it never
// covers the last field. It is over the page and under the app's header, whose open menu reaches down to it.
export function UnsavedBar({
  show,
  text,
  tone = 'plain',
  children,
}: {
  show: boolean;
  text: string;
  tone?: 'plain' | 'bad';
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

  if (!show) return null;
  return (
    <div
      ref={ref}
      role={tone === 'bad' ? 'alert' : 'status'}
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
