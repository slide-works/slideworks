import { useId, useRef } from 'react';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { useCopyText } from '../../../components/useCopyText';
import { pinFoot } from '../../sharing/pinFoot';
import { fileSize } from './fileWords';
import { PAGE_FILES_TEST_IDS } from './testIds';
import type { OpenFile } from './useFileOpening';

export type FileViewDialogProps = {
  open: OpenFile;
  pageName: string;
  owner: string | null;
  onDownload(): void;
  onClose(): void;
};

const COPY_LABEL = { idle: 'Copy', copied: 'Copied', failed: "Couldn't copy" };

// A text file as plain text, with who last changed it. SlideWorks never runs it or reads it as HTML.
export function FileViewDialog({
  open,
  pageName,
  owner,
  onDownload,
  onClose,
}: FileViewDialogProps) {
  const titleId = useId();
  const noteId = useId();
  const contents = useRef<HTMLPreElement>(null);
  const { state, copy } = useCopyText(contents);
  const { file, text } = open;
  const lines = text.replace(/\n$/, '').split('\n').length;

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={noteId}
      testId={PAGE_FILES_TEST_IDS.dialog}
      widthClassName="max-w-4xl"
      onClose={onClose}
    >
      <header className="grid grid-cols-1 gap-1 border-b border-edge p-4 wrap-anywhere">
        <h3 id={titleId} className="font-mono text-base font-bold break-all text-ink">
          {file.name}
        </h3>
        <span className="text-meta text-ink-muted">
          {fileSize(file.bytes)} · {lines === 1 ? '1 line' : `${lines} lines`} · from the page{' '}
          {pageName}
          {owner !== null && ` by ${owner}`}
        </span>
        <span className="text-meta text-ink-muted">Last changed {file.changed}</span>
      </header>
      <div className="flex flex-wrap justify-end gap-1 border-b border-edge px-4 py-2">
        <button
          type="button"
          data-testid={PAGE_FILES_TEST_IDS.copy}
          className="btn-ghost"
          onClick={() => copy(text)}
        >
          {COPY_LABEL[state]}
        </button>
        <button
          type="button"
          data-testid={PAGE_FILES_TEST_IDS.download}
          className="btn-ghost"
          onClick={onDownload}
        >
          Download
        </button>
      </div>
      <div className="m-4 flex max-h-[60vh] gap-3 overflow-auto rounded-lg bg-panel-2 p-3 font-mono text-meta">
        <pre aria-hidden="true" className="text-right text-ink-faint select-none">
          {Array.from({ length: lines }, (_, index) => index + 1).join('\n')}
        </pre>
        <pre
          ref={contents}
          tabIndex={0}
          aria-label="Contents"
          data-testid={PAGE_FILES_TEST_IDS.contents}
          className="flex-1 text-ink"
        >
          {text}
        </pre>
      </div>
      <footer
        ref={pinFoot}
        className="dialog-foot flex flex-wrap items-center justify-between gap-2 px-4"
      >
        <span id={noteId} className="text-meta text-ink-muted">
          SlideWorks shows this file as text and never runs it.
        </span>
        <button
          type="button"
          data-testid={PAGE_FILES_TEST_IDS.close}
          className="btn-ghost"
          onClick={onClose}
        >
          Close
        </button>
      </footer>
    </ModalDialog>
  );
}
