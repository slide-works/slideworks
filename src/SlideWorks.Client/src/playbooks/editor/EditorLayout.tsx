import type { ReactNode } from 'react';

// The editors' two columns: the form, and the cards beside it (under it below 1024 px). One tree at every width, so a
// resize never remounts the form and loses what was typed.
export function EditorLayout({ children, cards }: { children: ReactNode; cards: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="grid min-w-0 grid-cols-1 gap-4">{children}</div>
      <div className="grid min-w-0 grid-cols-1 gap-3">{cards}</div>
    </div>
  );
}

// The title row of a form that isn't saved yet: the way back, what it is, and the form's buttons.
export function NewTitleRow({
  back,
  title,
  actions,
}: {
  back: ReactNode;
  title: string;
  actions: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {back}
      <h1 className="min-w-0 flex-1 text-lg font-bold text-ink">{title}</h1>
      {actions}
    </div>
  );
}
