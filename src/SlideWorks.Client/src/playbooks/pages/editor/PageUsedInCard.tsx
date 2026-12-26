import { Link } from 'react-router-dom';
import type { PageEditorView } from '../types';
import { PAGE_EDITOR_TEST_IDS } from './testIds';
import { VISIBILITY_LABEL } from '../../../components/sharing/shareLabel';

const people = (count: number) => (count === 1 ? '1 by someone else' : `${count} by someone else`);

// Where the page is used: the person's own playbooks (each with its visibility, linked) and a count of other people's.
export function PageUsedInCard({ view }: { view: PageEditorView }) {
  const { yours, others } = view.usedIn;
  return (
    <aside data-testid={PAGE_EDITOR_TEST_IDS.usedInCard} className="panel grid gap-2 p-3">
      <h2 className="text-base font-bold text-ink">Used in</h2>
      {yours.length === 0 && others === 0 && (
        <p className="text-meta text-ink-muted">
          Not in any playbook yet. To use it in one, open the playbook and choose + Add a page.
        </p>
      )}
      {yours.length > 0 && (
        <ul className="grid gap-1">
          {yours.map((playbook) => (
            <li key={playbook.id} className="flex items-center gap-2 text-meta">
              <Link to={`/playbooks/${encodeURIComponent(playbook.id)}`}>{playbook.name}</Link>
              <span className="text-ink-muted">{VISIBILITY_LABEL[playbook.visibility]}</span>
            </li>
          ))}
        </ul>
      )}
      {others > 0 && <p className="text-meta text-ink-muted">{people(others)}</p>}
    </aside>
  );
}
