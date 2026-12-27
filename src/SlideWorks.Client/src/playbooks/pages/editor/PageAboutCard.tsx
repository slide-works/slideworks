import type { PageEditorView } from '../types';
import { PAGE_EDITOR_TEST_IDS } from './testIds';
import { VISIBILITY_LABEL } from '../../../components/sharing/shareLabel';

// The side card: who made the page, when and whether it is public. `view.id` is empty on a new page.
export function PageAboutCard({ view }: { view: PageEditorView }) {
  const saved = view.id !== '';
  return (
    <aside
      data-testid={PAGE_EDITOR_TEST_IDS.aboutCard}
      data-page={view.id}
      className="panel grid gap-2 p-3"
    >
      <h2 className="text-base font-bold text-ink">About this page</h2>
      {saved && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-meta">
          <dt className="text-ink-muted">Owner</dt>
          <dd>{view.owner ?? 'You'}</dd>
          <dt className="text-ink-muted">Visibility</dt>
          <dd>{VISIBILITY_LABEL[view.visibility]}</dd>
          <dt className="text-ink-muted">Created</dt>
          <dd>{view.created}</dd>
          <dt className="text-ink-muted">Last edit</dt>
          <dd>{view.lastEdit}</dd>
        </dl>
      )}
      <p className="text-meta text-ink-muted">
        Edits reach every playbook that uses it the next time it runs. There are no versions.
      </p>
    </aside>
  );
}
