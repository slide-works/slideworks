import { useEffect, useId, useState } from 'react';
import { redirectToSignIn } from '../../../api/client';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import type { PageEditorView, PageFileView } from '../types';
import { contentUrl, sizeText } from './filesText';
import { FILE_LIST_TEST_IDS as IDS } from './testIds';

type Load = { kind: 'loading' } | { kind: 'loaded'; text: string } | { kind: 'failed' };

// One text file of a page, read only and as plain text. SlideWorks never runs it.
export function FileDialog({
  file,
  page,
  onClose,
}: {
  file: PageFileView;
  page: PageEditorView;
  onClose(): void;
}) {
  const titleId = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let current = true;
    const read = async () => {
      const response = await fetch(contentUrl(file.id), { credentials: 'same-origin' });
      if (response.status === 401) redirectToSignIn(window.location);
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      return response.text();
    };
    read().then(
      (text) => {
        if (current) setLoad({ kind: 'loaded', text });
      },
      () => {
        if (current) setLoad({ kind: 'failed' });
      },
    );
    return () => {
      current = false;
    };
  }, [file.id]);

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={titleId}
      testId={IDS.dialog}
      widthClassName="max-w-3xl"
      onClose={onClose}
    >
      <div className="grid gap-3 p-4">
        <div className="grid gap-0.5">
          <h2 id={titleId} className="text-base font-bold break-all text-ink">
            {file.name}
          </h2>
          <span className="text-meta text-ink-muted">
            {sizeText(file.bytes)} · from the page {page.name}
            {page.owner !== null && ` by ${page.owner}`}
          </span>
          <span className="text-meta text-ink-muted">Last changed {file.changed}</span>
        </div>
        {load.kind === 'loading' && <p className="text-meta text-ink-muted">Loading…</p>}
        {load.kind === 'failed' && (
          <p role="alert" data-testid={IDS.error} className="text-meta text-bad">
            Couldn&apos;t open {file.name}.{' '}
            {page.owner === null
              ? 'It was removed, or SlideWorks could not be reached.'
              : `${page.owner} removed it or made the page private.`}
          </p>
        )}
        {load.kind === 'loaded' && (
          <pre
            tabIndex={0}
            aria-label="Contents"
            data-testid={IDS.text}
            className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-xs whitespace-pre-wrap text-white"
          >
            {load.text}
          </pre>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-meta text-ink-muted">
            SlideWorks shows this file as text and never runs it.
          </span>
          <span className="flex gap-2">
            <a
              href={contentUrl(file.id)}
              download={file.name}
              data-testid={IDS.dialogDownload}
              className="btn-ghost"
            >
              Download
            </a>
            <button type="button" data-testid={IDS.close} className="btn-ghost" onClick={onClose}>
              Close
            </button>
          </span>
        </div>
      </div>
    </ModalDialog>
  );
}
