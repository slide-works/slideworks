import { useId } from 'react';
import { ModalDialog } from '../components/sharing/ModalDialog';

export type KeyRow = [keys: string, does: string];

// The "?" panel: the keys that work in the window it was opened from.
export function KeysDialog({ rows, onClose }: { rows: KeyRow[]; onClose(): void }) {
  const titleId = useId();
  const noteId = useId();
  return (
    <ModalDialog labelledBy={titleId} describedBy={noteId} testId="keys-help" onClose={onClose}>
      <div className="grid gap-3 px-[18px] pt-4 pb-4 text-left font-sans">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          Keyboard shortcuts
        </h2>
        <p id={noteId} className="sr-only">
          Press Escape to close.
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-meta">
          {rows.map(([keys, does]) => (
            <div key={keys} data-testid="keys-help-row" className="contents">
              <dt className="font-mono text-ink">{keys}</dt>
              <dd className="text-ink-muted">{does}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="btn-ghost justify-self-end" onClick={onClose}>
          Close
        </button>
      </div>
    </ModalDialog>
  );
}

// What has been typed of a slide number. The status region stays, so a screen reader hears the number appear.
export function TypedSlide({ digits, className }: { digits: string; className: string }) {
  return (
    <p role="status" className={`pointer-events-none z-20 flex justify-center ${className}`}>
      {digits && (
        <span
          data-testid="typed-slide"
          className="rounded-lg bg-black/85 px-3 py-1.5 font-sans text-sm text-white"
        >
          Go to slide {digits} · Enter
        </span>
      )}
    </p>
  );
}
