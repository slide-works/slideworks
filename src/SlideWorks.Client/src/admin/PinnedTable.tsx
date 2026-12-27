import { useEffect, useRef, useState, type ReactNode } from 'react';

// The first column of a table that scrolls sideways: it stays in place, solid, with a shaded edge. A cell across all
// columns is left alone. A head with its own band colour sets --pinned-head.
const PINNED = [
  'data-scrolls:[&_tr>:first-child:not([colspan])]:sticky',
  'data-scrolls:[&_tr>:first-child:not([colspan])]:left-0',
  'data-scrolls:[&_tr>:first-child:not([colspan])]:z-10',
  'data-scrolls:[&_tr>:first-child:not([colspan])]:shadow-[1px_0_0_var(--color-edge-strong),6px_0_8px_-4px_color-mix(in_srgb,var(--color-ink)_25%,transparent)]',
  'data-scrolls:[&_thead_th:first-child]:bg-(--pinned-head,var(--color-panel))',
  'data-scrolls:[&_tbody_tr>:first-child:not([colspan])]:bg-panel',
].join(' ');

// The box of a wide admin table. It is a named region, and takes a Tab stop only while there is something to scroll.
export function PinnedTable({
  label,
  className,
  children,
}: {
  label: string;
  className: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const element = box.current!;
    const observer = new ResizeObserver(() =>
      setScrolls(element.scrollWidth > element.clientWidth),
    );
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={box}
      role="region"
      aria-label={label}
      tabIndex={scrolls ? 0 : undefined}
      data-scrolls={scrolls || undefined}
      className={`overflow-x-auto ${PINNED} ${className}`}
    >
      {children}
    </div>
  );
}
