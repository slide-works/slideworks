import { ModalDialog } from '../../components/sharing/ModalDialog';
import { ReadOnlyFiles } from './files/ReadOnlyFiles';
import { PICKER_TEST_IDS } from './picker/testIds';
import { PAGE_GONE, usePageText } from './picker/usePageText';
import { PAGES_TEST_IDS } from './testIds';
import { sharingText } from '../list/sharingText';

export type PageViewPanelProps = {
  // The page to show, or null while the panel is closed.
  pageId: string | null;
  onClose(): void;
};

// Shows one page's text and files over a playbook, read only and as plain text.
export function PageViewPanel({ pageId, onClose }: PageViewPanelProps) {
  const text = usePageText(pageId);
  if (pageId === null) return null;
  return (
    <ModalDialog
      labelledBy="page-view-name"
      describedBy="page-view-name"
      testId={PAGES_TEST_IDS.viewPanel}
      widthClassName="max-w-2xl"
      onClose={onClose}
    >
      <div className="grid max-h-[calc(100dvh-3rem)] grid-cols-1 content-start gap-3 overflow-y-auto p-4">
        <div className="flex items-start justify-between gap-3">
          <h2
            id="page-view-name"
            data-testid={PICKER_TEST_IDS.panelName}
            className="min-w-0 text-base font-bold wrap-anywhere text-ink"
          >
            {text.kind === 'loaded' ? text.page.name : 'Page'}
          </h2>
          <button
            type="button"
            data-testid={PICKER_TEST_IDS.panelClose}
            className="btn-ghost"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {text.kind === 'loading' && <p className="text-meta text-ink-muted">Loading…</p>}
        {text.kind === 'gone' && (
          <p
            data-testid={PICKER_TEST_IDS.panelGone}
            role="alert"
            className="text-meta text-ink-muted"
          >
            {PAGE_GONE}
          </p>
        )}
        {text.kind === 'failed' && (
          <p role="alert" className="text-meta text-ink-muted">
            {text.message}
          </p>
        )}
        {text.kind === 'loaded' && (
          <>
            <p className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
              <span data-testid={PICKER_TEST_IDS.panelOwner}>
                {text.page.owner === null ? 'Yours' : `By ${text.page.owner}`}
              </span>
              <span data-testid={PICKER_TEST_IDS.panelVisibility}>
                {sharingText(text.page, text.page.isOwner)}
              </span>
            </p>
            <pre
              data-testid={PICKER_TEST_IDS.panelText}
              className="max-h-96 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-lg bg-slate-900 p-3 font-mono text-xs text-white"
            >
              {text.page.text}
            </pre>
            <ReadOnlyFiles key={text.page.id} page={text.page} />
          </>
        )}
      </div>
    </ModalDialog>
  );
}
