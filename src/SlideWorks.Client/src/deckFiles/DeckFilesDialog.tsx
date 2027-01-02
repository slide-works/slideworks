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
  const beforeClose = useRef<BeforeClose | null>(null);
  // A save is running: a second Esc or click waits for it.
  const leaving = useRef(false);
  // The face the last first click was on.
  const clicked = useRef(fileId);

  // The other face took away what had focus; on opening, this comes after showModal. A layout effect, so a face that
  // focuses something in its own effect comes after it and keeps the focus.
  useLayoutEffect(() => heading.current?.focus(), [fileId]);

  const guardClose = useCallback((check: BeforeClose) => {
    beforeClose.current = check;
    return () => {
      if (beforeClose.current === check) beforeClose.current = null;
    };
  }, []);

  const leave = async (go: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    try {
      if ((await beforeClose.current?.()) === false) return;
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
      // The heading is not a tab stop, so ModalDialog's wrap doesn't see it.
      event.preventDefault();
    }
  }

  // The second click of a double click whose first changed the face, as Remove's does: what is under the pointer now was
  // never aimed at.
  function onClickCapture(event: MouseEvent) {
    if (event.detail < 2) clicked.current = fileId;
    else if (clicked.current !== fileId) {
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
          {files.finished && `${files.finished.name} is uploaded.`}
        </p>
        <DropArea drop={fileId === null ? files.drop : null}>
          <div className="@container sticky top-0 z-10 border-b border-edge bg-panel px-[min(1rem,4vw)] py-3">
            <div className="flex flex-wrap items-center gap-[min(0.75rem,2vw)]">
              {fileId !== null && (
                <button
                  type="button"
                  data-testid={IDS.back}
                  className="btn-ghost shrink-0"
                  onClick={() => void leave(() => files.backToList())}
                >
                  ‹ Files
                </button>
              )}
              {/* In a narrow window, or with large text, on a line of its own under the buttons. */}
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 @max-[17rem]:order-last @max-[17rem]:basis-full">
                <h3
                  id="deck-files-title"
                  ref={heading}
                  tabIndex={-1}
                  data-testid={IDS.title}
                  className="text-base font-semibold outline-none"
                >
                  {fileId === null ? 'Files' : 'File'}
                </h3>
                <span id="deck-files-deck" className="min-w-0 truncate text-xs text-ink-muted">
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
        </DropArea>
      </ModalDialog>
    </div>
  );
}
