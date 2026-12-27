import type { ReactNode } from 'react';

// The template editor's three columns from 1024 px: the tab list, the open tab's panel, and the preview over the
// publish checklist. Below that they stack with the preview between the tabs and the panel, which is the order of
// the elements, so the keyboard follows what is on screen.
export function EditorColumns({
  tabs,
  panel,
  preview,
  checklist,
}: Record<'tabs' | 'panel' | 'preview' | 'checklist', ReactNode>) {
  // The second row takes a tall panel's extra height, so the checklist stays right under the preview.
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      <p className="text-meta text-ink-muted lg:hidden">
        This editor is easier to use on a computer.
      </p>
      <div className="grid min-w-0 lg:row-span-2">{tabs}</div>
      <div className="grid min-w-0 lg:col-start-3 lg:row-start-1">{preview}</div>
      <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">{panel}</div>
      <div className="grid min-w-0 lg:col-start-3 lg:row-start-2">{checklist}</div>
    </div>
  );
}
