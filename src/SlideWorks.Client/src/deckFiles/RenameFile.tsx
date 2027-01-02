import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileResult } from './useDeckFiles';

type RenameFileProps = {
  name: string;
  save(name: string): DeckFileResult;
  // Saved, cancelled or left as it was.
  done(): void;
};

// The file's name as a field. A refused name, such as a taken one, keeps the field open with the reason.
export function RenameFile({ name, save, done }: RenameFileProps) {
  const input = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => input.current?.select(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    if (draft === name) {
      done();
      return;
    }
    saving.current = true;
    setError(null);
    const failure = await save(draft);
    saving.current = false;
    if (failure === null) done();
    else {
      setError(failure.message);
      input.current?.focus();
    }
  }

  // Esc is the field's own here: without preventDefault it would close the Files window.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    done();
  }

  return (
    <form className="grid grid-cols-1 gap-2" onSubmit={submit} onKeyDown={onKeyDown}>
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
        <button type="submit" data-testid={IDS.renameSave} className="btn-primary">
          Save
        </button>
        <button type="button" data-testid={IDS.renameCancel} className="btn-ghost" onClick={done}>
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
