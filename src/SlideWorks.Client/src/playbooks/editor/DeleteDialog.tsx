import { useId, useState } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { deletePlaybook, playbookFailure } from '../api';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

export type DeleteDialogProps = {
  view: PlaybookEditorView;
  open: boolean;
  // `deleted` is true once the playbook is gone; the part that holds the dialog then goes back to /playbooks.
  onClose(deleted: boolean): void;
};

// "Delete "{name}"?": mounted by the header. Stays open on a failure and says why.
export function DeleteDialog({ open, ...rest }: DeleteDialogProps) {
  return open ? <OpenDeleteDialog {...rest} /> : null;
}

// Mounted only while open, so its busy flag and any failure start fresh each time it opens.
function OpenDeleteDialog({ view, onClose }: Omit<DeleteDialogProps, 'open'>) {
  const titleId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await deletePlaybook(view.id);
    } catch (failure) {
      setBusy(false);
      setError(playbookFailure(failure).message);
      return;
    }
    onClose(true);
  };

  // C6 words it for several people; one person and nobody get the same sentence with the people part fitted.
  const loses =
    view.sharedWith === 0
      ? ''
      : view.sharedWith === 1
        ? ", and the 1 person it's shared with loses it"
        : `, and the ${view.sharedWith} people it's shared with lose it`;

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={hintId}
      testId={PLAYBOOKS_TEST_IDS.deleteDialog}
      widthClassName="max-w-md"
      onClose={() => !busy && onClose(false)}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Delete &quot;{view.name}&quot;?
        </h2>
        <p id={hintId} className="text-meta text-ink-muted">
          Agents can&apos;t find it after this{loses}. Decks made from it stay as they are.
        </p>
        {error !== null && (
          <p role="alert" className="text-meta text-bad">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => onClose(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.deleteConfirm}
            className="btn-primary"
            disabled={busy}
            onClick={remove}
          >
            Delete
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
