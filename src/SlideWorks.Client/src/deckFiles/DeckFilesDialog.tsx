import { useCallback, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { ModalDialog } from '../components/sharing/ModalDialog';
import { DropArea } from './DropArea';
import { FileDetail } from './FileDetail';
import { FileList } from './FileList';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { useDeckFilesContext, type DeckFiles } from './useDeckFiles';

// Run before a file is left: false keeps the file open (it says why itself).
export type BeforeClose = () => Promise<boolean>;

const FRAME =
  'max-w-[880px] max-sm:m-0 max-sm:h-dvh max-sm:max-h-dvh max-sm:w-full max-sm:max-w-full max-sm:rounded-none';

// The Files window: one modal with two faces, the list and one file. Draws nothing while it is closed.
export function DeckFilesDialog() {
  const files = useDeckFilesContext();
  return files?.window ? <FilesWindow files={files} fileId={files.window.fileId} /> : null;
}

function FilesWindow({ files, fileId }: { files: DeckFiles; fileId: string | null }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const onFile = fileId !== null;
  // The page's list has it; "File" only for one it has not read yet.
  const name = files.items?.find((item) => item.id === fileId)?.name ?? 'File';
  // One for each part of the file's face that has something to finish first: the note, a rename.
  const beforeClose = useRef(new Set<BeforeClose>());
  // A save is running: a second Esc or click waits for it.
  const leaving = useRef(false);

  // The other face took away what had focus; on opening, this comes after showModal. A layout effect, so a face that
  // focuses something in its own effect comes after it and keeps the focus.
  useLayoutEffect(() => heading.current?.focus(), [fileId]);

  const guardClose = useCallback((check: BeforeClose) => {
    const checks = beforeClose.current;
    checks.add(check);
    return () => void checks.delete(check);
  }, []);

  const leave = async (go: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      const ready = await Promise.all([...beforeClose.current].map((check) => check()));
      if (ready.includes(false)) return;
      go();
    } finally {
      leaving.current = false;
    }
  };
  const close = () => void leave(files.close);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.defaultPrevented) {
      // Also stops the browser's own cancel, which it won't let a page refuse twice.
      event.preventDefault();
      close();
    } else if (event.key === 'Tab' && event.shiftKey && event.target === heading.current) {
      // The heading is not a tab stop, so ModalDialog's wrap doesn't see it. ‹ Files is the stop before it.
      event.preventDefault();
      back.current?.focus();
    }
  }

  // The second click of a double click lands on whatever took the first one's place: the next file's row, another face,
  // the first file under the button that opened the window. Dismissing that one too does no harm.
  function onClickCapture(event: MouseEvent) {
    const dismisses = (event.target as Element).closest('[data-repeatable]') !== null;
    if (event.detail > 1 && !dismisses) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  return (
    // Not a box of its own: it only hears what happens in the dialog.
    <div className="contents" onKeyDown={onKeyDown} onClickCapture={onClickCapture}>
      <ModalDialog
        labelledBy="deck-files-title"
        describedBy="deck-files-deck"
        testId={IDS.dialog}
        widthClassName={FRAME}
        onClose={close}
      >
        {/* Outside both faces, so an upload is said on either, and not again when they change. */}
        <p role="status" data-testid={IDS.finished} className="sr-only">
          {/* Keyed, so the same sentence for another upload is said again. */}
          {files.finished && (
            <span key={files.finished.key}>{`${files.finished.name} is uploaded.`}</span>
          )}
        </p>
        <DropArea
          drop={onFile ? null : files.drop}
          invite={
            files.full
              ? 'Drop a file with the same name to replace one.'
              : 'Drop files to add them.'
          }
        >
          {/* What the file's face measures: a long name takes less of a narrow window's pinned header. */}
          <div className="@container/window">
            <div className="@container sticky top-0 z-10 border-b border-edge bg-panel px-[min(1rem,4vw)] py-3">
              <div className="flex flex-wrap items-center gap-[min(0.75rem,2vw)]">
                {onFile && (
                  <button
                    ref={back}
                    type="button"
                    data-testid={IDS.back}
                    className="btn-ghost shrink-0"
                    onClick={() => void leave(() => files.backToList())}
                  >
                    ‹ Files
                  </button>
                )}
                {/* In a narrow window, or with large text, on a line of its own under the buttons. */}
                <div
                  className={`flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 ${
                    onFile
                      ? '@max-[36rem]/window:order-last @max-[36rem]/window:basis-full'
                      : '@max-[17rem]:order-last @max-[17rem]:basis-full'
                  }`}
                >
                  <h3
                    id="deck-files-title"
                    ref={heading}
                    tabIndex={-1}
                    data-testid={IDS.title}
                    // Two lines where the window is narrow: the whole name is then under the header too (FileDetail).
                    className={`text-base font-semibold outline-none ${
                      onFile ? 'min-w-0 wrap-anywhere @max-[36rem]/window:line-clamp-2' : ''
                    }`}
                  >
                    {onFile ? name : 'Files'}
                  </h3>
                  <span
                    id="deck-files-deck"
                    // On a file the header is its name, as designed; the dialog is still described by the deck.
                    className={onFile ? 'sr-only' : 'min-w-0 truncate text-xs text-ink-muted'}
                  >
                    {files.title}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={IDS.close}
                  className="btn-ghost ml-auto shrink-0"
                  onClick={close}
                >
                  ✕ Close
                </button>
              </div>
            </div>
            <div className="p-4">
              {fileId === null ? (
                <FileList />
              ) : (
                <FileDetail key={fileId} fileId={fileId} guardClose={guardClose} />
              )}
            </div>
          </div>
        </DropArea>
      </ModalDialog>
    </div>
  );
}
