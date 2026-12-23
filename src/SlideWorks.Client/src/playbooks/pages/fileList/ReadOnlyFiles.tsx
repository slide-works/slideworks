import { useState } from 'react';
import type { PageEditorView, PageFileView } from '../types';
import { FileDialog } from './FileDialog';
import { contentUrl, sizeText } from './filesText';
import { FILE_LIST_TEST_IDS as IDS } from './testIds';

// A page's files to read and download, with no way to change them. A page without files shows nothing.
export function ReadOnlyFiles({ page }: { page: PageEditorView }) {
  const [viewing, setViewing] = useState<PageFileView | null>(null);
  if (page.files.length === 0) return null;
  return (
    <section data-testid={IDS.list} aria-label="Files" className="grid gap-2">
      <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">Files</span>
      {page.owner !== null && (
        <span data-testid={IDS.note} className="text-meta text-ink-muted">
          These files are {page.owner}&apos;s. An agent that runs a playbook with this page may run
          them on your laptop, so check them first.
        </span>
      )}
      <ul className="grid gap-2">
        {page.files.map((file) => (
          <li key={file.id} data-testid={IDS.row} className="panel flex items-center gap-2 p-3">
            <span className="grid min-w-0">
              <span className="font-mono text-meta break-all text-ink">{file.name}</span>
              <span className="text-meta text-ink-muted">
                {sizeText(file.bytes)}
                {!file.isText && ' · not text, so it can’t be shown here'} · changed {file.changed}
              </span>
            </span>
            <span className="ml-auto flex gap-1">
              {file.isText && (
                <button
                  type="button"
                  data-testid={IDS.view}
                  aria-label={`View ${file.name}`}
                  className="btn-ghost"
                  onClick={() => setViewing(file)}
                >
                  View
                </button>
              )}
              <a
                href={contentUrl(file.id)}
                download={file.name}
                data-testid={IDS.download}
                aria-label={`Download ${file.name}`}
                className="btn-ghost"
              >
                Download
              </a>
            </span>
          </li>
        ))}
      </ul>
      {viewing !== null && (
        <FileDialog file={viewing} page={page} onClose={() => setViewing(null)} />
      )}
    </section>
  );
}
