import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

export type EditorHeaderProps = { view: PlaybookEditorView; onShare(): void };

// The editor's title row: the name, Share and the menu (Duplicate, Delete). A shared playbook (canEdit false) shows neither.
// TODO: Share, the menu, Duplicate and mounting DeleteDialog.
export function EditorHeader({ view }: EditorHeaderProps) {
  return (
    <div data-testid={PLAYBOOKS_TEST_IDS.editorHeader}>
      <h1 className="text-lg font-bold text-ink">{view.name}</h1>
    </div>
  );
}
