import { Link } from 'react-router-dom';
import { PAGES_LIST_TEST_IDS } from './testIds';

// The list before there is a page to show.
export function PagesEmpty() {
  return (
    <div
      data-testid={PAGES_LIST_TEST_IDS.empty}
      className="panel grid justify-items-center gap-1 px-6 py-10 text-center"
    >
      <p className="font-semibold text-ink">No pages yet</p>
      <p className="max-w-lg text-meta text-ink-muted">
        Write down a prompt you keep repeating, such as how to read your sprint data.
      </p>
      <Link to="/playbooks/pages/new" className="btn-primary mt-3">
        + New page
      </Link>
      <p className="max-w-lg text-meta text-ink-muted">
        Or, after an agent builds slides you like, ask it to <i>&quot;save that as a page&quot;</i>.
      </p>
    </div>
  );
}
