import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

export type DeleteDialogProps = {
  view: PlaybookEditorView;
  open: boolean;
  // `deleted` is true once the playbook is gone; the part that holds the dialog then goes back to /playbooks.
  onClose(deleted: boolean): void;
};

// "Delete "{name}"?": mounted by the header.
// TODO: the sentence, Delete and Cancel.
export function DeleteDialog({ open, onClose }: DeleteDialogProps) {
  if (!open) return null;
  return (
    <div role="dialog" aria-label="Delete playbook" data-testid={PLAYBOOKS_TEST_IDS.deleteDialog}>
      <h2 className="text-base font-bold text-ink">Delete playbook</h2>
      <button type="button" onClick={() => onClose(false)}>
        Cancel
      </button>
    </div>
  );
}
