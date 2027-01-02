import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { BeforeClose } from './DeckFilesDialog';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileResult } from './useDeckFiles';

type FileNoteProps = {
  note: string | null;
  save(note: string): DeckFileResult;
  guardClose(check: BeforeClose): () => void;
};

// What is being typed, and what the field held before it.
type Draft = { text: string; base: string };
type Status = { saved: true } | { saved: false; message: string } | null;

// The note saves when the field is left, and before the window leaves the file. While nothing is typed the field
// follows the file, so a change by someone else shows; what is being typed stays.
export function FileNote({ note, save, guardClose }: FileNoteProps) {
  const id = useId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [status, setStatus] = useState<Status>(null);
  // The draft as of the last event, ahead of the next render.
  const latest = useRef<Draft | null>(null);
  const sending = useRef<Promise<boolean> | null>(null);

  const hold = (next: Draft | null) => {
    latest.current = next;
    setDraft(next);
  };

  // False when the note could not be saved. A save already on its way is waited for, not sent again.
  const commit = (): Promise<boolean> => {
    const current = latest.current;
    if (current === null || current.text === current.base) {
      if (sending.current !== null) return sending.current;
      hold(null);
      return Promise.resolve(true);
    }
    const { text, base } = current;
    latest.current = { text, base: text };
    const done: Promise<boolean> = (sending.current ?? Promise.resolve(true))
      .then(() => save(text))
      .then((failure) => {
        if (sending.current === done) sending.current = null;
        if (failure === null) {
          if (latest.current?.text === text) {
            hold(null);
            setStatus({ saved: true });
          }
          return true;
        }
        // Still unsaved: the next leave sends it again.
        if (latest.current?.base === text) hold({ text: latest.current.text, base });
        setStatus({ saved: false, message: failure.message });
        return false;
      });
    sending.current = done;
    return done;
  };

  const check = useRef(commit);
  useLayoutEffect(() => {
    check.current = commit;
  });
  useLayoutEffect(() => guardClose(() => check.current()), [guardClose]);

  const failed = status !== null && !status.saved;
  return (
    <div className="grid grid-cols-1 gap-2">
      <label htmlFor={id} className="font-semibold">
        Note for whoever hands it out
      </label>
      <textarea
        id={id}
        data-testid={IDS.note}
        rows={3}
        className="field w-full resize-y"
        aria-invalid={failed}
        aria-describedby={`${id}-status`}
        value={draft?.text ?? note ?? ''}
        onChange={(event) => {
          hold({ text: event.target.value, base: latest.current?.base ?? note ?? '' });
          setStatus(null);
        }}
        onBlur={() => void commit()}
      />
      <div id={`${id}-status`} role="status">
        {status?.saved && (
          <p data-testid={IDS.noteSaved} className="text-xs text-ink-muted">
            Saved
          </p>
        )}
        {status !== null && !status.saved && (
          <p data-testid={IDS.noteError} className="text-bad">
            {status.message}
          </p>
        )}
      </div>
    </div>
  );
}
