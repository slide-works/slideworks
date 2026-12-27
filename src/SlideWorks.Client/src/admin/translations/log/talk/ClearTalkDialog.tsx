import { useId, useState } from 'react';
import { ApiError, api } from '../../../../api/client';
import { ModalDialog } from '../../../../components/sharing/ModalDialog';
import { TRANSLATION_LOG_API } from './useTranslationLogTalk';
import { TRANSLATION_LOG_TALK_TEST_IDS as IDS } from './testIds';

const UNREACHABLE = "Can't reach SlideWorks";

type ClearTalkDialogProps = {
  runId: string;
  open: boolean;
  // `cleared` is true once the server cleared the talk; the page then goes back to the log tab.
  onClose(cleared: boolean): void;
};

// "Clear this talk's text" confirm (D11): POST .../{runId}/clear. Stays open on a failure and shows the server's words.
export function ClearTalkDialog({ open, ...rest }: ClearTalkDialogProps) {
  return open ? <OpenClearTalkDialog {...rest} /> : null;
}

// Mounted only while open, so its busy flag and any failure start fresh each time it opens.
function OpenClearTalkDialog({ runId, onClose }: Omit<ClearTalkDialogProps, 'open'>) {
  const titleId = useId();
  const hintId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clear = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`${TRANSLATION_LOG_API}/${runId}/clear`);
    } catch (failure) {
      setBusy(false);
      setError(failure instanceof ApiError ? failure.message : UNREACHABLE);
      return;
    }
    onClose(true);
  };

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={hintId}
      testId={IDS.clearDialog}
      widthClassName="max-w-md"
      onClose={() => !busy && onClose(false)}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Clear this talk&apos;s text
        </h2>
        <p id={hintId} className="text-meta text-ink-muted">
          Clear the text of this talk? Timings and models stay. This can&apos;t be undone.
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
            onClick={() => onClose(false)}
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
            Clear
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
