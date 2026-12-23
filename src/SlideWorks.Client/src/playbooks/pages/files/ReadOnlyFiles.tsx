import type { PageEditorView } from '../types';
import { FileRow } from './FileRows';
import { FileViewDialog } from './FileViewDialog';
import { PAGE_FILES_TEST_IDS } from './testIds';
import { useFileOpening } from './useFileOpening';

// A page's files to read and download, with no way to change them: on someone else's page and beside a playbook. A page
// without files shows nothing. The caller keys it by the page.
export function ReadOnlyFiles({ page }: { page: PageEditorView }) {
  const opening = useFileOpening(page.owner);
  if (page.files.length === 0) return null;
  return (
    <section data-testid={PAGE_FILES_TEST_IDS.section} aria-label="Files" className="grid gap-2">
      <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">Files</span>
      {page.owner !== null && (
        <span data-testid={PAGE_FILES_TEST_IDS.note} className="text-meta text-ink-muted">
          These files are {page.owner}&apos;s. An agent that runs a playbook with this page may run
          them on your laptop, so check them first.
        </span>
      )}
      <ul className="grid gap-2">
        {page.files.map((file) => (
          <FileRow
            key={file.id}
            file={file}
            editing={null}
            onView={() => void opening.view(file)}
            onDownload={() => void opening.download(file)}
          />
        ))}
      </ul>
      {opening.error !== null && (
        <p role="alert" data-testid={PAGE_FILES_TEST_IDS.error} className="text-meta text-bad">
          {opening.error}
        </p>
      )}
      {opening.open !== null && (
        <FileViewDialog
          key={opening.open.file.id}
          open={opening.open}
          pageName={page.name}
          owner={page.owner}
          onDownload={() => opening.open && void opening.download(opening.open.file)}
          onClose={opening.close}
        />
      )}
    </section>
  );
}
