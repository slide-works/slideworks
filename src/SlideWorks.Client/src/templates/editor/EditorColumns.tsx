import type { ReactNode } from 'react';

// The template editor's three columns from 1024 px: the tab list, the open tab's panel, and the preview over the
// publish checklist. Below that they stack in the same order.
export function EditorColumns({
  tabs,
  panel,
  preview,
  checklist,
}: Record<'tabs' | 'panel' | 'preview' | 'checklist', ReactNode>) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1fr)]">
      {tabs}
      {panel}
      <div className="grid gap-5">
        {preview}
        {checklist}
      </div>
    </div>
  );
}
