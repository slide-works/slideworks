import { useId, useState } from 'react';
import { ApiError, api } from '../../../api/client';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { TRANSLATION_LOG_TEST_IDS as IDS } from './testIds';
import type { TranslationLogListView } from './types';
import { TRANSLATION_LOG_API } from './useTranslationLog';

const UNREACHABLE = "Can't reach SlideWorks";

type ClearAllDialogProps = {
  open: boolean;
  // `list` is what the server answered once it cleared every talk; null when the person cancelled.
  onClose(list: TranslationLogListView | null): void;
};

// "Clear all logs" confirm (D11): POST /api/admin/translation-log/clear. Stays open on a failure and shows the server's words.
export function ClearAllDialog({ open, ...rest }: ClearAllDialogProps) {
  return open ? <OpenClearAllDialog {...rest} /> : null;
}

// Mounted only while open, so its busy flag and any failure start fresh each time it opens.
function OpenClearAllDialog({ onClose }: Omit<ClearAllDialogProps, 'open'>) {
  const titleId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clear = async () => {
    setBusy(true);
    setError(null);
    try {
      onClose(await api.post<TranslationLogListView>(`${TRANSLATION_LOG_API}/clear`));
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof ApiError ? failure.message : UNREACHABLE);
    }
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={hintId}
      testId={IDS.clearDialog}
      widthClassName="max-w-md"
      onClose={() => !busy && onClose(null)}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Clear all logs
        </h2>
        <p id={hintId} className="text-meta text-ink-muted">
          Clear the text of every logged talk? Timings and models stay. This can&apos;t be undone.
        </p>
        {error !== null && (
          <p role="alert" data-testid={IDS.clearError} className="text-meta text-bad">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            data-testid={IDS.clearCancel}
            className="btn-ghost"
            disabled={busy}
            onClick={() => onClose(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid={IDS.clearConfirm}
            className="btn-danger"
            disabled={busy}
            onClick={clear}
          >
            Clear all
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
