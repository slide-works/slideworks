import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { Link } from 'react-router-dom';

// The list before there is a playbook to show: none of their own, none shared with them and none public.
export function PlaybooksEmpty() {
  return (
    <div
      data-testid={PLAYBOOKS_TEST_IDS.empty}
      className="panel grid justify-items-center gap-1 px-6 py-10 text-center"
    >
      <p className="font-semibold text-ink">No playbooks of your own yet</p>
      <p className="max-w-lg text-meta text-ink-muted">
        Make one for a deck you build again and again, such as a sprint review. If you only need one
        reusable prompt, make a page.
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-3">
        <Link to="/playbooks/new" className="btn-primary">
          + New playbook
        </Link>
        <Link
          to="/playbooks/pages/new"
          data-testid={PLAYBOOKS_TEST_IDS.emptyNewPage}
          className="btn-ghost"
        >
          + New page
        </Link>
      </div>
      <p className="max-w-lg text-meta text-ink-muted">
        Or, after an agent builds a deck with you, ask it to{' '}
        <i>&quot;save how we built this as a playbook&quot;</i>. It can do that with{' '}
        <code className="font-mono text-[12.5px]">create_playbook</code>.
      </p>
    </div>
  );
}
