import { useCallback, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { SlideFileRow } from './SlideFileRow';
import { SlideUploadRow } from './SlideUploadRow';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { UseExisting } from './UseExisting';
import { useDeckFilesContext, type DeckFiles } from './useDeckFiles';

type SlideFilesProps = { slideId: string };

// One slide's files, under its speaker notes. Draws nothing for a person who can't edit the deck.
export function SlideFiles({ slideId }: SlideFilesProps) {
  const files = useDeckFilesContext();
  return files === null ? null : <Section files={files} slideId={slideId} />;
}

// What the status line says. turn goes up with each sentence, and the key is new with it, so the same sentence twice is
// said twice.
type Said = { turn: number; key: string; text: string };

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
  const others = files.items.filter((file) => !goesHere(file));
  const uploads = files.uploads.filter((upload) => upload.slide === slideId);

  const [said, setSaid] = useState<Said | null>(null);
  const say = useCallback((text: string, key?: string) => {
    setSaid((last) => {
      const turn = (last?.turn ?? 0) + 1;
      return { turn, key: key ?? `said-${turn}`, text };
    });
  }, []);

  // An upload of this slide's that goes in while the section shows: not one from before it was drawn, and not one the
  // open Files window says itself.
  const { finished } = files;
  const [heard, setHeard] = useState(finished?.key);
  if (finished?.key !== heard) {
    setHeard(finished?.key);
    if (finished?.slide === slideId && files.window === null)
      say(`${finished.name} is uploaded.`, finished.key);
  }

  // The open list has nothing to offer.
  let nothing: string | null = null;
  if (picking && others.length === 0) {
    nothing =
      files.items.length === 0
        ? 'This deck has no files yet.'
        : 'Every file already goes with this slide.';
  }
  const [saidNothing, setSaidNothing] = useState(nothing);
  if (nothing !== saidNothing) {
    setSaidNothing(nothing);
    if (nothing !== null) say(nothing);
  }

  const close = () => {
    use.current?.focus();
    setPicking(false);
  };

  const pick = async ({ id, name }: DeckFiles['items'][number]) => {
    close();
    setFailure(null);
    const failed = await files.link(id, slideId);
    if (failed === null) say(`${name} goes with this slide now.`);
    else setFailure(failed.message);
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

  // The second click of a double click lands on whatever took the first one's place. Dismissing that one too does no
  // harm, and quick presses are how several refusals are cleared.
  function onClickCapture(event: MouseEvent) {
    const dismisses = (event.target as Element).closest('[data-repeatable]') !== null;
    if (event.detail > 1 && !dismisses) event.stopPropagation();
  }

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      // A press on its text keeps the focus, and so Esc and the arrows, in the section.
      tabIndex={-1}
      data-testid={IDS.section}
      // relative: holds the list's screen-reader label, which would otherwise make the slide window scroll.
      className="relative grid min-w-0 grid-cols-1 gap-2 border-t border-edge pt-3 outline-none"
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
          others={others}
          nothing={nothing}
          pick={(file) => void pick(file)}
          back={toUse}
        />
      )}
      <p role="status" className="sr-only">
        {said && <span key={said.key}>{said.text}</span>}
      </p>
      {failure !== null && (
        <p role="alert" data-testid={IDS.sectionError} className="text-bad">
          {failure}
        </p>
      )}
    </div>
  );
}
