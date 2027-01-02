import { useCallback, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { SlideFileRow } from './SlideFileRow';
import { SlideUploadRow } from './SlideUploadRow';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { UseExisting } from './UseExisting';
import { useDeckFilesContext, type DeckFiles } from './useDeckFiles';
import { useFinishedHere } from './useFinishedHere';

type SlideFilesProps = { slideId: string };

// One slide's files, under its speaker notes. Draws nothing for a person who can't edit the deck.
export function SlideFiles({ slideId }: SlideFilesProps) {
  const files = useDeckFilesContext();
  return files === null ? null : <Section files={files} slideId={slideId} />;
}

function Section({ files, slideId }: SlideFilesProps & { files: DeckFiles }) {
  const add = useRef<HTMLButtonElement>(null);
  const use = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Where the focus goes when what held it does.
  const toAdd = useCallback(() => add.current?.focus(), []);
  const toUse = useCallback(() => use.current?.focus(), []);
  const [picking, setPicking] = useState(false);
  // Why the last pick failed.
  const [failure, setFailure] = useState<string | null>(null);
  const titleId = useId();
  const listId = useId();
  const fullId = useId();

  const goesHere = (file: DeckFiles['items'][number]) =>
    file.slides.some((slide) => slide.id === slideId);
  const linked = files.items.filter(goesHere);
  const uploads = files.uploads.filter((upload) => upload.slide === slideId);
  const finished = useFinishedHere(files, slideId);

  const close = () => {
    use.current?.focus();
    setPicking(false);
  };

  const pick = async (fileId: string) => {
    close();
    setFailure(null);
    const failed = await files.link(fileId, slideId);
    if (failed !== null) setFailure(failed.message);
  };

  function onKeyDown(event: KeyboardEvent) {
    // The arrows are the section's own: they don't turn the slide.
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation();
    // Esc closes the list and no more: the slide window would take it too.
    else if (event.key === 'Escape' && picking) {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  // The second click of a double click lands on whatever took the first one's place.
  function onClickCapture(event: MouseEvent) {
    if (event.detail > 1) event.stopPropagation();
  }

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      data-testid={IDS.section}
      className="grid min-w-0 grid-cols-1 gap-2 border-t border-edge pt-3"
      onKeyDown={onKeyDown}
      onClickCapture={onClickCapture}
    >
      <h4 id={titleId} className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
        Files for this slide
      </h4>
      {linked.length === 0 && uploads.length === 0 && (
        <p data-testid={IDS.sectionEmpty} className="text-ink-faint">
          No files for this slide yet.
        </p>
      )}
      {(linked.length > 0 || uploads.length > 0) && (
        <ul className="grid grid-cols-1 gap-1">
          {uploads.map((upload) => (
            <SlideUploadRow key={upload.key} upload={upload} files={files} back={toAdd} />
          ))}
          {linked.map((file) => (
            <SlideFileRow key={file.id} file={file} back={toAdd} open={() => files.open(file.id)} />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {/* aria-disabled, not disabled: it keeps the focus when the deck fills up under it. */}
        <button
          ref={add}
          type="button"
          data-testid={IDS.sectionAdd}
          aria-disabled={files.full !== null}
          aria-describedby={files.full === null ? undefined : fullId}
          className="btn-ghost"
          onClick={() => {
            if (files.full === null) input.current?.click();
          }}
        >
          + Add a file
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          data-testid={IDS.sectionInput}
          onChange={(event) => {
            files.add(event.target.files ?? [], { slide: slideId });
            event.target.value = '';
          }}
        />
        <button
          ref={use}
          type="button"
          data-testid={IDS.sectionUse}
          aria-expanded={picking}
          aria-controls={picking ? listId : undefined}
          className="btn-ghost"
          onClick={() => {
            setFailure(null);
            setPicking(!picking);
          }}
        >
          Use one from this deck
        </button>
      </div>
      {files.full !== null && (
        <p id={fullId} data-testid={IDS.sectionFull} className="text-ink-muted">
          {files.full}
        </p>
      )}
      {picking && (
        <UseExisting
          id={listId}
          others={files.items.filter((file) => !goesHere(file))}
          none={files.items.length === 0}
          pick={(fileId) => void pick(fileId)}
          back={toUse}
        />
      )}
      <p role="status" className="sr-only">
        {finished}
      </p>
      {failure !== null && (
        <p role="alert" data-testid={IDS.sectionError} className="text-bad">
          {failure}
        </p>
      )}
    </div>
  );
}
