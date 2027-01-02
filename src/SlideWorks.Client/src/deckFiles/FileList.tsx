import { useCallback, useRef, useState } from 'react';
import { FileRow } from './FileRow';
import { RemovedNote } from './RemovedNote';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { UploadRow } from './UploadRow';
import { useDeckFilesContext } from './useDeckFiles';

// The Files window's list of files and uploads.
export function FileList() {
  const files = useDeckFilesContext()!;
  const input = useRef<HTMLInputElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const line = useRef<HTMLParagraphElement>(null);
  // The file Undo brought back.
  const [restored, setRestored] = useState<string | null>(null);
  // Where focus goes when what had it goes: Add files, or the count while that is off.
  const back = useCallback(() => {
    const button = add.current;
    (button && !button.disabled ? button : line.current)?.focus();
  }, []);
  const { items, uploads, removed, finished, full } = files;
  const empty = items.length === 0 && uploads.length === 0;

  const restore = async (id: string) => {
    const failed = await files.restore(id);
    if (failed === null) setRestored(id);
    return failed;
  };

  return (
    <div data-testid={IDS.list} className="relative grid grid-cols-1 gap-3 text-meta wrap-anywhere">
      {files.window?.message && (
        <p role="alert" data-testid={IDS.notice} className="text-bad">
          {files.window.message}
        </p>
      )}
      {removed && (
        <RemovedNote
          key={removed.id}
          removed={removed}
          undo={() => restore(removed.id)}
          back={back}
        />
      )}
      {/* Before the button: the dialog's Tab wrap counts a hidden input, so it must not be the last. */}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        data-testid={IDS.input}
        onChange={(event) => {
          files.add(event.target.files ?? []);
          event.target.value = '';
        }}
      />
      {/* One element for both looks, so the button that may hold the focus stays. */}
      <div
        data-testid={empty ? IDS.empty : undefined}
        className={
          empty
            ? 'grid justify-items-center gap-3 rounded-panel border-2 border-dashed border-edge-strong p-6 text-center'
            : 'flex flex-wrap items-center justify-between gap-3'
        }
      >
        <p
          ref={line}
          tabIndex={-1}
          data-testid={empty ? undefined : IDS.count}
          className="text-ink-muted"
        >
          {empty
            ? 'Keep handouts, worksheets and sources with this deck.'
            : `${items.length} of ${files.max} files`}
        </p>
        <button
          ref={add}
          type="button"
          data-testid={IDS.add}
          aria-describedby={full ? 'deck-files-full' : undefined}
          disabled={full !== null}
          className="btn-primary"
          onClick={() => input.current?.click()}
        >
          + Add files
        </button>
      </div>
      {full && (
        <p id="deck-files-full" data-testid={IDS.full}>
          {full}
        </p>
      )}
      {uploads.length > 0 && (
        <ul className="grid grid-cols-1 gap-2">
          {uploads.map((upload) => (
            <UploadRow key={upload.key} upload={upload} files={files} back={back} />
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <>
          <ul className="divide-y divide-edge">
            {items.map((file) => (
              <FileRow
                key={file.id}
                file={file}
                open={() => files.open(file.id)}
                focus={file.id === restored}
                back={back}
              />
            ))}
          </ul>
          <p className="text-xs text-ink-muted">Or drop files anywhere in this window.</p>
        </>
      )}
      <p role="status" data-testid={IDS.finished} className="sr-only">
        {finished && `${finished.name} is uploaded.`}
      </p>
    </div>
  );
}
