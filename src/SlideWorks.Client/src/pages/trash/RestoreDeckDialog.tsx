import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../../api/client';
import type { DeletedDeckRow } from '../../api/types';
import { ModalDialog } from '../../components/sharing/ModalDialog';

export function RestoreDeckDialog({ deck, onClose }: { deck: DeletedDeckRow; onClose(): void }) {
  const navigate = useNavigate();
  const titleId = useId();
  const descriptionId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const mounted = useRef(false);
  const errorMessage = useRef<HTMLParagraphElement>(null);

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (error !== null) errorMessage.current?.focus();
  }, [error]);

  const close = () => {
    if (!submitting.current) onClose();
  };

  const restore = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await api.post<void>(`/api/decks/${encodeURIComponent(deck.id)}/restore`, {
        confirmed: true,
      });
    } catch (failure) {
      if (!mounted.current) return;
      submitting.current = false;
      setPending(false);
      setError(
        failure instanceof ApiError
          ? (failure.detail ?? failure.message)
          : "Couldn't restore this deck. Check your connection and try again.",
      );
      return;
    }
    if (mounted.current) void navigate(`/decks/${encodeURIComponent(deck.id)}`, { replace: true });
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      testId="deck-restore-dialog"
      widthClassName="max-w-md"
      onClose={close}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="break-words text-base font-bold text-ink">
          Restore &quot;{deck.title}&quot;?
        </h2>
        <p id={descriptionId} className="text-meta text-ink-muted">
          This deck will return to your library. Restoring also restores this deck’s previous
          sharing and links.
        </p>
        {error !== null && (
          <p
            ref={errorMessage}
            role="alert"
            tabIndex={-1}
            data-testid="deck-restore-error"
            className="text-meta text-bad"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            data-testid="deck-restore-cancel"
            className="btn-ghost"
            aria-label={`Cancel restoring deck "${deck.title}"`}
            autoFocus
            disabled={pending}
            onClick={close}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="deck-restore-confirm"
            className="btn-primary"
            aria-label={`Restore deck "${deck.title}"`}
            disabled={pending}
            onClick={restore}
          >
            {pending ? 'Restoring…' : 'Restore deck'}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
