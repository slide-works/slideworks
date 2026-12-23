import { Link } from 'react-router-dom';
import { PLAYBOOKS_TEST_IDS } from '../testIds';

const LINK = 'text-accent-dark underline';

// The line under the title: what a playbook is, and how an agent runs one (C6 text).
export function AgentBanner() {
  return (
    <p data-testid={PLAYBOOKS_TEST_IDS.agentBanner} className="text-meta text-ink-muted">
      A playbook pulls{' '}
      <Link to="/playbooks/pages" className={LINK}>
        pages
      </Link>{' '}
      together and points at a{' '}
      <Link to="/templates" className={LINK}>
        template
      </Link>
      , so an agent can build the same kind of deck again. To run one, connect the SlideWorks MCP,
      then ask{' '}
      <code className="font-mono text-[12.5px] text-ink">
        use the sprint-review playbook to build the deck for Sprint 10
      </code>
    </p>
  );
}
