import { useRef } from 'react';
import { SameNameQuestion } from './SameNameQuestion';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFiles, DeckFileUpload } from './useDeckFiles';
import { useHandOnFocus } from './useHandOnFocus';

type UploadRowProps = {
  upload: DeckFileUpload;
  files: DeckFiles;
  // Takes the focus when the row goes with it.
  back(): void;
};

// A file on its way, asking about its name, or refused.
export function UploadRow({ upload, files, back }: UploadRowProps) {
  const row = useRef<HTMLLIElement>(null);
  useHandOnFocus(row, back);
  const { key, name, state } = upload;
  // The pressed button goes, so the row holds the focus first.
  const press = (act: () => void) => {
    row.current!.focus();
    act();
  };
  return (
    <li
      ref={row}
      tabIndex={-1}
      data-testid={IDS.upload}
      data-state={state}
      className="flex flex-wrap items-center gap-3 rounded-panel border border-edge p-3"
    >
      <div className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        <b data-testid={IDS.uploadName} className="block font-semibold">
          {name}
        </b>
        {state === 'sending' && (
          <>
            <span data-testid={IDS.uploadProgress} className="text-ink-muted">
              Uploading, {upload.percent}% of {upload.size}
            </span>
            <progress
              aria-label={`Uploading ${name}`}
              className="block h-1.5 w-full accent-accent"
              max={100}
              value={upload.percent}
            />
          </>
        )}
        {state === 'refused' && (
          <span role="alert" data-testid={IDS.uploadMessage} className="text-bad">
            {upload.message}
          </span>
        )}
      </div>
      {state === 'asking' ? (
        <SameNameQuestion
          name={name}
          message={upload.message}
          answer={(answer) => press(() => files.answer(key, answer))}
        />
      ) : (
        <button
          type="button"
          data-testid={state === 'sending' ? IDS.uploadCancel : IDS.uploadDismiss}
          aria-label={`${state === 'sending' ? 'Cancel' : 'Dismiss'} ${name}`}
          className="btn-ghost"
          onClick={() =>
            press(() => (state === 'sending' ? files.cancel(key) : files.dismiss(key)))
          }
        >
          {state === 'sending' ? 'Cancel' : 'Dismiss'}
        </button>
      )}
    </li>
  );
}
