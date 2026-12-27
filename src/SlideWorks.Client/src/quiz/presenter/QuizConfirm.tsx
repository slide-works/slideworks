import { useEffect, useId, useRef } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import type { QuizButton } from './quizActions';
import { QUIZ_CONFIRM_TEST_IDS as IDS } from './testIds';

// Asks before a replay or playing again. Focus starts on Cancel; the window's keys do nothing while it is open.
export function QuizConfirm({
  asking,
  onConfirm,
  onCancel,
}: {
  asking: QuizButton;
  onConfirm(): void;
  onCancel(): void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancel.current?.focus();
  }, []);
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId={IDS.dialog}
      widthClassName="max-w-md"
      onClose={onCancel}
    >
      <div className="grid gap-4 p-5">
        <h2 id={titleId} className="text-base font-bold text-ink">
          {asking.label}
        </h2>
        <p id={bodyId} className="text-meta text-ink-muted">
          {asking.confirm}
        </p>
        <div className="flex justify-end gap-2">
          <button
            ref={cancel}
            type="button"
            data-testid={IDS.no}
            className="btn-ghost"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid={IDS.yes}
            className="btn-primary"
            onClick={(event) => {
              if (event.detail <= 1) onConfirm();
            }}
          >
            {asking.label}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
