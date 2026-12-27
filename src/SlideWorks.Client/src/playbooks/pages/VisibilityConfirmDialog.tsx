import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { PAGES_TEST_IDS } from './testIds';

export type VisibilityConfirmDialogProps = {
  open: boolean;
  title: string;
  lines: string[];
  // A last paragraph with its own markup.
  note?: ReactNode;
  confirmLabel: string;
  // The confirm button deletes something.
  destructive?: boolean;
  busy: boolean;
  onConfirm(): void;
  onCancel(): void;
};

// A confirmation for a visibility change or a delete: a title, the lines that say what happens, Cancel and the confirm
// button. Focus starts on Cancel. While busy, both buttons are off and Escape does nothing.
export function VisibilityConfirmDialog({ open, ...rest }: VisibilityConfirmDialogProps) {
  return open ? <OpenDialog {...rest} /> : null;
}

function OpenDialog({
  title,
  lines,
  note,
  confirmLabel,
  destructive = false,
  busy,
  onConfirm,
  onCancel,
}: Omit<VisibilityConfirmDialogProps, 'open'>) {
  const titleId = useId();
  const bodyId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId={PAGES_TEST_IDS.visibilityDialog}
      widthClassName="max-w-md"
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <div className="grid grid-cols-1 gap-4 p-5 wrap-anywhere">
        <h2 id={titleId} className="text-base font-bold text-ink">
          {title}
        </h2>
        <div id={bodyId} className="grid grid-cols-1 gap-2">
          {lines.map((line) => (
            <p key={line} className="text-meta text-ink-muted">
              {line}
            </p>
          ))}
          {note}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            data-testid={PAGES_TEST_IDS.visibilityCancel}
            className="btn-ghost"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid={PAGES_TEST_IDS.visibilityConfirm}
            className={destructive ? 'btn-danger' : 'btn-primary'}
            disabled={busy}
            aria-busy={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
