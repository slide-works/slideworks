import { PLAYBOOKS_TEST_IDS } from '../testIds';
import { Link } from 'react-router-dom';

// The Yours group before the person has a playbook of their own.
export function PlaybooksEmpty() {
  return (
    <div
      data-testid={PLAYBOOKS_TEST_IDS.empty}
      className="panel grid justify-items-center gap-1 px-6 py-10 text-center"
    >
      <p className="font-semibold text-ink">Save how you build a deck, once</p>
      <p className="max-w-lg text-meta text-ink-muted">
        A playbook is the steps for a deck you make again and again, such as a sprint review. Any
        agent with the SlideWorks MCP can follow it.
      </p>
      <Link to="/playbooks/new" className="btn-primary mt-3">
        + New playbook
      </Link>
      <p className="max-w-lg text-meta text-ink-muted">
        Or, after an agent builds a deck with you, ask it to{' '}
        <i>&quot;save how we built this as a playbook&quot;</i>. It can do that with{' '}
        <code className="font-mono text-[12.5px]">create_playbook</code>.
      </p>
    </div>
  );
}
