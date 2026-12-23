import { useEffect, useId, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import { ModalDialog } from '../../components/sharing/ModalDialog';

type DeleteDeckDialogProps = {
  id: string;
  title: string;
  onDeleted(): void;
  onClose(): void;
};

export function DeleteDeckDialog({ id, title, onDeleted, onClose }: DeleteDeckDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const close = () => {
    if (!submitting.current) onClose();
  };

  const remove = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await api.del<void>(`/api/decks/${encodeURIComponent(id)}`, {
        body: { confirmed: true },
      });
    } catch (failure) {
      if (!mounted.current) return;
      submitting.current = false;
      setPending(false);
      setError(
        failure instanceof ApiError
          ? (failure.detail ?? failure.message)
          : "Couldn't delete this deck. Check your connection and try again.",
      );
      return;
    }
    onDeleted();
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      testId="deck-delete-dialog"
      widthClassName="max-w-md"
      onClose={close}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Delete &quot;{title}&quot;?
        </h2>
        <p id={descriptionId} className="text-meta text-ink-muted">
          This deck will move to Trash. It will be removed for everyone, and shared links will stop
          working. Only the owner can restore it from Trash.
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
            data-testid="deck-delete-cancel"
            autoFocus
            disabled={pending}
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="deck-delete-confirm"
            className="btn-primary"
            aria-label={`Delete deck "${title}"`}
            disabled={pending}
            onClick={remove}
          >
            {pending ? 'Deleting…' : 'Delete deck'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
