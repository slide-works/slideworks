import { ReadOnlyFiles } from './files/ReadOnlyFiles';
import { PICKER_TEST_IDS } from './picker/testIds';
import { PAGE_GONE, usePageText } from './picker/usePageText';
import { PAGES_TEST_IDS } from './testIds';
import { VISIBILITY_LABEL } from '../../components/sharing/shareLabel';

export type PageViewPanelProps = {
  // The page to show, or null while the panel is closed.
  pageId: string | null;
  onClose(): void;
};

// Shows one page's text and files beside a playbook, read only and as plain text.
export function PageViewPanel({ pageId, onClose }: PageViewPanelProps) {
  const text = usePageText(pageId);
  if (pageId === null) return null;
  return (
    <aside
      data-testid={PAGES_TEST_IDS.viewPanel}
      aria-label="Page"
      className="grid content-start gap-3 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 data-testid={PICKER_TEST_IDS.panelName} className="text-base font-bold text-ink">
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
              {VISIBILITY_LABEL[text.page.visibility]}
            </span>
          </p>
          <pre
            data-testid={PICKER_TEST_IDS.panelText}
            className="max-h-96 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-3 font-mono text-xs text-white"
          >
            {text.page.text}
          </pre>
          <ReadOnlyFiles key={text.page.id} page={text.page} />
        </>
      )}
    </aside>
  );
}
