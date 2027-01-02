import { useRef, type RefObject } from 'react';
import { SectionItem } from './SlideFileRow';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFiles, DeckFileUpload } from './useDeckFiles';

type SlideUploadRowProps = {
  upload: DeckFileUpload;
  files: DeckFiles;
  back: RefObject<HTMLButtonElement | null>;
};

// A file on its way to this slide: how far it is, the same-name question, or why it was refused.
export function SlideUploadRow({ upload, files, back }: SlideUploadRowProps) {
  const text = useRef<HTMLDivElement>(null);
  const { key, state } = upload;

  // The buttons of the question go once it is answered.
  const answer = (choice: 'replace' | 'both') => {
    text.current?.focus();
    files.answer(key, choice);
  };
  const end = {
    sending: () => files.cancel(key),
    asking: () => files.answer(key, 'cancel'),
    refused: () => files.dismiss(key),
  }[state];

  return (
    <SectionItem
      back={back}
      data-testid={IDS.upload}
      data-state={state}
      className="flex flex-wrap items-center gap-2 rounded-panel border border-edge p-3"
    >
      <div ref={text} tabIndex={-1} className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        {state === 'asking' && <b className="block font-semibold">Replace the file?</b>}
        <span data-testid={IDS.uploadName} className="block font-semibold">
          {upload.name}
        </span>
        {state === 'sending' ? (
          <>
            <span data-testid={IDS.uploadProgress} className="text-ink-muted">
              Uploading, {upload.percent}% of {upload.size}
            </span>
            <progress
              aria-label={`Uploading ${upload.name}`}
              className="block h-1.5 w-full accent-accent"
              max={100}
              value={upload.percent}
            />
          </>
        ) : (
          <span
            role="alert"
            data-testid={IDS.uploadMessage}
            className={state === 'refused' ? 'text-bad' : 'text-ink'}
          >
            {upload.message}
            {state === 'asking' && ' Replacing it keeps its slide and its earlier versions.'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {state === 'asking' && (
          <>
            <button
              key="replace"
              type="button"
              data-testid={IDS.uploadReplace}
              className="btn-primary"
              onClick={() => answer('replace')}
            >
              Replace
            </button>
            <button
              key="both"
              type="button"
              data-testid={IDS.uploadKeepBoth}
              className="btn-ghost"
              onClick={() => answer('both')}
            >
              Keep both
            </button>
          </>
        )}
        {/* One element in every state, so the focus stays on it when the state changes. */}
        <button
          key="end"
          type="button"
          data-testid={state === 'refused' ? IDS.uploadDismiss : IDS.uploadCancel}
          className="btn-ghost"
          onClick={end}
        >
          {state === 'refused' ? 'Dismiss' : 'Cancel'}
        </button>
      </div>
    </SectionItem>
  );
}
