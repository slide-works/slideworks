import { useId, useState } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { templateErrorMessage } from '../api';

// "Discard the draft?" before it happens. The dialog stays open on a failure and says why. Rendered only while open.
export function DiscardDraftDialog({
  version,
  onCancel,
  onDiscard,
}: {
  version: number;
  onCancel(): void;
  onDiscard(): Promise<void>;
}) {
  const titleId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discard = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDiscard();
    } catch (failure) {
      setBusy(false);
      setError(templateErrorMessage(failure));
    }
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={hintId}
      testId="discard-draft-dialog"
      widthClassName="max-w-md"
      onClose={() => !busy && onCancel()}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Discard the draft?
        </h2>
        <p id={hintId} className="text-meta text-ink-muted">
          Your unpublished changes are lost. The template goes back to version {version}.
        </p>
        {error !== null && (
          <p role="alert" className="text-meta text-bad">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn-danger" disabled={busy} onClick={discard}>
            Discard draft
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
