import type { ReactNode, Ref } from 'react';

// The title band of a profile panel. A panel that moves focus to its title passes headingRef.
export function PanelHeader({
  id,
  title,
  headingRef,
  children,
}: {
  id: string;
  title: string;
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
}) {
  return (
    <div className="border-b border-edge px-4 py-3">
      <h3
        id={id}
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className="text-sm font-bold text-ink"
      >
        {title}
      </h3>
      {children}
    </div>
  );
}
