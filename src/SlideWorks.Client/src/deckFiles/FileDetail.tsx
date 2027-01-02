import { useCallback, useRef, useState } from 'react';
import type { BeforeClose } from './DeckFilesDialog';
import { FileNote } from './FileNote';
import { FileVersions, type VersionFailure } from './FileVersions';
import { RenameFile } from './RenameFile';
import { SlideChips } from './SlideChips';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileDetail } from './types';
import { UploadBar } from './UploadBar';
import { useDeckFile } from './useDeckFile';
import { useHandOnFocus } from './useHandOnFocus';
import {
  useDeckFilesContext,
  type DeckFileResult,
  type DeckFiles,
  type DeckFileUpload,
} from './useDeckFiles';

export type FileDetailProps = {
  fileId: string;
  // Registers what runs before the file is left, by Esc, Close or ‹ Files; returns its removal.
  guardClose(check: BeforeClose): () => void;
};

// The Files window's face for one file.
export function FileDetail({ fileId, guardClose }: FileDetailProps) {
  const files = useDeckFilesContext()!;
  const { detail, error } = useDeckFile(fileId);
  return (
    <div data-testid={IDS.detail} className="grid grid-cols-1 gap-5 text-meta">
      {error && (
        <p role="alert" data-testid={IDS.error} className="text-bad">
          {error}
        </p>
      )}
      {detail === null ? (
        !error && (
          <p data-testid={IDS.loading} className="text-ink-muted">
            Loading…
          </p>
        )
      ) : (
        <OneFile files={files} detail={detail} guardClose={guardClose} />
      )}
    </div>
  );
}

type OneFileProps = {
  files: DeckFiles;
  detail: DeckFileDetail;
  guardClose: FileDetailProps['guardClose'];
};

function OneFile({ files, detail: { file, versions }, guardClose }: OneFileProps) {
  const rename = useRef<HTMLButtonElement>(null);
  const replace = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // Where focus goes when a new version's row goes with it.
  const toReplace = useCallback(() => replace.current?.focus(), []);
  const [renaming, setRenaming] = useState(false);
  // Why the last press failed, and the version it was for if it was one's.
  const [failure, setFailure] = useState<VersionFailure | { message: string } | null>(null);

  const press = async (call: DeckFileResult, version?: number) => {
    setFailure(null);
    const failed = await call;
    if (failed !== null) setFailure({ message: failed.message, version });
  };
  // The calls on their way, which a second press doesn't send again.
  const running = useRef(new Set<string>());
  const once = async (key: string, call: () => DeckFileResult, version?: number) => {
    if (running.current.has(key)) return;
    running.current.add(key);
    await press(call(), version);
    running.current.delete(key);
  };

  return (
    <>
      {renaming ? (
        <RenameFile
          name={file.name}
          save={(name) => files.change(file.id, { name })}
          guardClose={guardClose}
          done={(focused) => {
            setRenaming(false);
            if (focused) rename.current?.focus();
          }}
        />
      ) : (
        // The window's header shows the name. Here it is on screen only where the header cuts it short.
        <h4
          data-testid={IDS.name}
          className="sr-only text-base font-semibold wrap-anywhere @max-[36rem]/window:not-sr-only"
        >
          {file.name}
        </h4>
      )}
      <div className="flex flex-wrap gap-2">
        <a
          href={files.contentUrl(file.id, file.version)}
          download
          data-testid={IDS.download}
          className="btn-primary"
        >
          Download
        </a>
        <button
          ref={replace}
          type="button"
          data-testid={IDS.replace}
          className="btn-ghost"
          onClick={() => input.current?.click()}
        >
          Replace
        </button>
        <input
          ref={input}
          type="file"
          hidden
          data-testid={IDS.replaceInput}
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            if (chosen) files.replace(file.id, chosen);
            event.target.value = '';
          }}
        />
        <button
          ref={rename}
          type="button"
          data-testid={IDS.rename}
          className="btn-ghost"
          onClick={() => setRenaming(true)}
        >
          Rename
        </button>
        <button
          type="button"
          data-testid={IDS.remove}
          className="btn-ghost text-bad hover:text-bad"
          onClick={() => void once('remove', () => files.remove(file.id))}
        >
          Remove
        </button>
      </div>
      {failure !== null && !('version' in failure && failure.version !== undefined) && (
        <p role="alert" data-testid={IDS.error} className="text-bad">
          {failure.message}
        </p>
      )}
      <SlideChips
        linked={file.slides}
        slides={files.slides}
        link={(slide) => void press(files.link(file.id, slide))}
        unlink={(slide) => void press(files.unlink(file.id, slide))}
      />
      <FileNote
        note={file.note}
        save={(note) => files.change(file.id, { note })}
        guardClose={guardClose}
      />
      {files.uploads
        .filter((upload) => upload.fileId === file.id)
        .map((upload) => (
          <NewVersion key={upload.key} upload={upload} files={files} back={toReplace} />
        ))}
      <FileVersions
        versions={versions}
        contentUrl={(number) => files.contentUrl(file.id, number)}
        use={(number) => void once(`use ${number}`, () => files.use(file.id, number), number)}
        failure={failure !== null && 'version' in failure ? failure : null}
      />
    </>
  );
}

// A new version on its way, or why it was refused.
function NewVersion({
  upload,
  files,
  back,
}: {
  upload: DeckFileUpload;
  files: DeckFiles;
  // Takes the focus when the row goes with it.
  back(): void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useHandOnFocus(row, back);
  const sending = upload.state === 'sending';
  return (
    <div
      ref={row}
      data-testid={IDS.upload}
      data-state={upload.state}
      className="flex flex-wrap items-center gap-3 rounded-panel border border-edge p-3"
    >
      <div className="min-w-0 flex-[1_1_12rem] wrap-anywhere">
        <b data-testid={IDS.uploadName} className="block font-semibold">
          {upload.name}
        </b>
        {sending ? (
          <>
            <span data-testid={IDS.uploadProgress} className="text-ink-muted">
              Uploading, {upload.percent}% of {upload.size}
            </span>
            <UploadBar name={upload.name} percent={upload.percent} />
          </>
        ) : (
          <span role="alert" data-testid={IDS.uploadMessage} className="text-bad">
            {upload.message}
          </span>
        )}
      </div>
      <button
        type="button"
        data-testid={sending ? IDS.uploadCancel : IDS.uploadDismiss}
        // Dismiss takes every press, the second of a double click too (DeckFilesDialog).
        data-repeatable={!sending || undefined}
        className="btn-ghost"
        onClick={() => (sending ? files.cancel(upload.key) : files.dismiss(upload.key))}
      >
        {sending ? 'Cancel' : 'Dismiss'}
      </button>
    </div>
  );
}
