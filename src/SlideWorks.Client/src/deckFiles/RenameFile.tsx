import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type { BeforeClose } from './DeckFilesDialog';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileResult } from './useDeckFiles';

type RenameFileProps = {
  name: string;
  save(name: string): DeckFileResult;
  // Saved, cancelled or left as it was. focused: the focus was still in the field or its buttons.
  done(focused: boolean): void;
  guardClose(check: BeforeClose): () => void;
};

// The file's name as a field. A refused name, such as a taken one, keeps the field open with the reason.
export function RenameFile({ name, save, done, guardClose }: RenameFileProps) {
  const input = useRef<HTMLInputElement>(null);
  // The save on its way.
  const saving = useRef<DeckFileResult | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // The name the field opened with: left as it was, it is not written over one changed meanwhile.
  const [opened] = useState(name);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => input.current?.select(), []);
  // The window waits for a rename on its way, and stays on the file if it is refused.
  useLayoutEffect(() => guardClose(async () => (await saving.current) === null), [guardClose]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (draft === opened) {
      leave();
      return;
    }
    setError(null);
    setBusy(true);
    saving.current = save(draft);
    const failure = await saving.current;
    saving.current = null;
    setBusy(false);
    if (failure === null) leave();
    else {
      setError(failure.message);
      input.current?.focus();
    }
  }

  // A press elsewhere during a save, such as into the note, keeps the focus there.
  function leave() {
    const focus = document.activeElement;
    done(focus === document.body || (form.current?.contains(focus) ?? false));
  }

  // Not while a save is running: its refusal would have nowhere to show.
  function cancel() {
    if (!saving.current) leave();
  }

  // Esc is the field's own here: without preventDefault it would close the Files window.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  }

  return (
    <form ref={form} className="grid grid-cols-1 gap-2" onSubmit={submit} onKeyDown={onKeyDown}>
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          data-testid={IDS.nameInput}
          aria-label="File name"
          aria-invalid={error !== null}
          aria-describedby={error === null ? undefined : 'deck-file-name-error'}
          className="field min-w-0 flex-[1_1_14rem]"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {/* aria-disabled, not disabled: it keeps the focus. submit ignores a second press. */}
        <button
          type="submit"
          data-testid={IDS.renameSave}
          aria-disabled={busy}
          className="btn-primary"
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" data-testid={IDS.renameCancel} className="btn-ghost" onClick={cancel}>
          Cancel
        </button>
      </div>
      {error !== null && (
        <p id="deck-file-name-error" role="alert" data-testid={IDS.nameError} className="text-bad">
          {error}
        </p>
      )}
    </form>
  );
}
