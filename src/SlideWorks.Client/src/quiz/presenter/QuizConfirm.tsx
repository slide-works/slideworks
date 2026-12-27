import { useEffect, useId, useRef } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import type { QuizButton } from './quizActions';
import { QUIZ_CONFIRM_TEST_IDS as IDS } from './testIds';
import { GUARD_MS } from './useQuizControl';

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
  // On a tablet the question opens under the finger: the second tap of a double tap answers nothing.
  const tablet = usePresenterTablet() !== null;
  const settled = useRef(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      settled.current = true;
    }, GUARD_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId={IDS.dialog}
      widthClassName="max-w-md"
      onClose={onCancel}
    >
      <div
        className="grid gap-4 p-5"
        // detail is 0 from a keyboard, which has no second tap to stray.
        onClickCapture={(event) => {
          if (tablet && !settled.current && event.detail > 0) event.stopPropagation();
        }}
      >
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
