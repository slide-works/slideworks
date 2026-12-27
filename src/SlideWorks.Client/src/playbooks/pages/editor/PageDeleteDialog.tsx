import { useState } from 'react';
import { VisibilityConfirmDialog } from '../VisibilityConfirmDialog';
import { deletePage, pageFailure } from '../api';
import type { PageEditorView } from '../types';

export type PageDeleteDialogProps = {
  view: PageEditorView;
  open: boolean;
  // `deleted` is true once the page is gone; `error` is the server's sentence when it was refused. The part that holds the
  // dialog then goes back to the list, or shows the error.
  onClose(outcome: { deleted: boolean; error: string | null }): void;
};

// "Delete "{name}"?": says how many playbooks will show the page as missing, from `usedIn`.
export function PageDeleteDialog({ view, open, onClose }: PageDeleteDialogProps) {
  const [busy, setBusy] = useState(false);
  const used = view.usedIn.yours.length + view.usedIn.others;

  const remove = async () => {
    setBusy(true);
    try {
      await deletePage(view.id);
      onClose({ deleted: true, error: null });
    } catch (failure) {
      onClose({ deleted: false, error: pageFailure(failure).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <VisibilityConfirmDialog
      open={open}
      title={`Delete "${view.name}"?`}
      lines={
        used === 0
          ? []
          : [
              `It's in ${used === 1 ? '1 playbook' : `${used} playbooks`}. The part shows as missing there, and their runs skip it.`,
            ]
      }
      confirmLabel="Delete page"
      destructive
      busy={busy}
      onConfirm={() => void remove()}
      onCancel={() => onClose({ deleted: false, error: null })}
    />
  );
}
