import { useEffect, useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import type { PageEditorView } from '../types';
import { FILES_MAX } from './fileWords';
import { FileRow, GoneRow, UploadRow } from './FileRows';
import { FileViewDialog } from './FileViewDialog';
import { ReadOnlyFiles } from './ReadOnlyFiles';
import { PAGE_FILES_TEST_IDS } from './testIds';
import { useFileOpening } from './useFileOpening';
import type { FileSlot, PageFilesDraft } from './usePageFiles';

export type PageFilesSectionProps = {
  view: PageEditorView;
  draft: PageFilesDraft;
  // The form's text, to say which files it names.
  text: string;
  onAddToText(name: string): void;
  // The server's refusal of a save that was about the files.
  error: string | null;
  // A save is running: the files stay as they were sent. The caller turns the controls off; a drop is ignored here.
  locked: boolean;
};

const HEADING = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';

// The files under a page's text. The owner adds (by button or drop), replaces and removes them, and Save sends them with
// the text. Anyone else reads them.
export function PageFilesSection(props: PageFilesSectionProps) {
  return props.view.canEdit ? (
    <EditableFiles {...props} />
  ) : (
    <ReadOnlyFiles key={props.view.id} page={props.view} />
  );
}

function EditableFiles({ view, draft, text, onAddToText, error, locked }: PageFilesSectionProps) {
  const opening = useFileOpening(view.owner);
  const [over, setOver] = useState(false);
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replacing = useRef<FileSlot | null>(null);
  const section = useRef<HTMLElement>(null);
  // The control that last had the focus here. A save turns it off, which drops the focus: it gets it back afterwards.
  // Listened to on the element, as React drops the events its own changes to the page cause.
  const focused = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = section.current!;
    const entered = (event: FocusEvent) => {
      focused.current = event.target as HTMLElement;
    };
    const left = (event: FocusEvent) => {
      // The person moved away; a control that was turned off did not.
      if (!(event.target as HTMLElement).matches(':disabled')) focused.current = null;
    };
    element.addEventListener('focusin', entered);
    element.addEventListener('focusout', left);
    return () => {
      element.removeEventListener('focusin', entered);
      element.removeEventListener('focusout', left);
    };
  }, []);
  const turnedOff = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (locked) {
      turnedOff.current = focused.current?.isConnected ? focused.current : null;
      return;
    }
    const was = turnedOff.current;
    turnedOff.current = null;
    // Not when the person has moved on meanwhile.
    const active = document.activeElement;
    if (was === null || (active !== document.body && active !== was)) return;
    // A file that was new has a new row once saved: then the first control still on.
    const back = was.isConnected
      ? was
      : section.current?.querySelector<HTMLElement>('button:enabled');
    back?.focus({ preventScroll: true });
  }, [locked]);

  const hasRows = draft.slots.length > 0 || draft.uploads.some((upload) => upload.refusal === null);

  const chooseReplacement = (slot: FileSlot) => {
    replacing.current = slot;
    replaceInput.current?.click();
  };

  const dragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    setOver(!locked);
  };

  const dropFiles = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (!locked) draft.add([...event.dataTransfer.files]);
  };

  const named = (name: string) => text.includes(`\`${name}\``);

  return (
    <section
      ref={section}
      aria-label="Files"
      data-testid={PAGE_FILES_TEST_IDS.section}
      className={`grid gap-2 ${over ? 'rounded outline-2 outline-offset-4 outline-accent outline-dashed' : ''}`}
      onDragOver={dragOver}
      onDragLeave={() => setOver(false)}
      onDrop={dropFiles}
    >
      {hasRows && (
        <>
          <span className={HEADING}>Files</span>
          <span className="text-meta text-ink-muted">
            Agents that run this page can read these. In the text, write a file&apos;s name in
            backticks.
          </span>
        </>
      )}
      <ul className="grid gap-2">
        {draft.slots.map((slot) =>
          slot.gone ? (
            <GoneRow
              key={slot.key}
              name={slot.file.name}
              named={named(slot.file.name)}
              canUndo={draft.canUndo(slot)}
              onUndo={() => draft.undo(slot)}
            />
          ) : (
            <FileRow
              key={slot.key}
              file={slot.file}
              editing={{
                slot,
                named: named(slot.file.name),
                replacing: draft.uploads.some(
                  (upload) => upload.replaces === slot.key && upload.refusal === null,
                ),
                onAddToText: () => onAddToText(slot.file.name),
                onReplace: () => chooseReplacement(slot),
                onRemove: () => draft.remove(slot),
              }}
              onView={() => void opening.view(slot.file)}
              onDownload={() => void opening.download(slot.file)}
            />
          ),
        )}
        {draft.uploads.map((upload) => (
          <UploadRow
            key={upload.key}
            upload={upload}
            onDrop={() => draft.drop(upload.key)}
            onRetry={() => draft.retry(upload)}
          />
        ))}
      </ul>
      {[opening.error, error].map(
        (message) =>
          message !== null && (
            <p
              key={message}
              role="alert"
              data-testid={PAGE_FILES_TEST_IDS.error}
              className="text-meta text-bad"
            >
              {message}
            </p>
          ),
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          data-testid={PAGE_FILES_TEST_IDS.add}
          className="btn-ghost"
          disabled={draft.full}
          onClick={() => addInput.current?.click()}
        >
          + Add a file
        </button>
        <span className="text-meta text-ink-muted">
          {draft.full
            ? `A page can have ${FILES_MAX} files. Remove one to add another.`
            : hasRows
              ? 'Any file, up to 10 MB each, 10 on a page.'
              : 'A script or data file the text tells the agent to use.'}
        </span>
        <input
          ref={addInput}
          type="file"
          multiple
          hidden
          data-testid={PAGE_FILES_TEST_IDS.input}
          onChange={(event) => {
            draft.add([...(event.target.files ?? [])]);
            // So that choosing the same file again is a change.
            event.target.value = '';
          }}
        />
        <input
          ref={replaceInput}
          type="file"
          hidden
          data-testid={PAGE_FILES_TEST_IDS.replaceInput}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            if (chosen && replacing.current) draft.replace(replacing.current, chosen);
            event.target.value = '';
          }}
        />
      </div>
      {opening.open !== null && (
        <FileViewDialog
          key={opening.open.file.id}
          open={opening.open}
          pageName={view.name}
          owner={view.owner}
          onDownload={() => opening.open && void opening.download(opening.open.file)}
          onClose={opening.close}
        />
      )}
    </section>
  );
}
