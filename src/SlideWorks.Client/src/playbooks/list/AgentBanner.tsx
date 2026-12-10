import { PLAYBOOKS_TEST_IDS } from '../testIds';
// The line that tells a person how an agent runs a playbook (C6 text).
export function AgentBanner() {
  return (
    <p
      data-testid={PLAYBOOKS_TEST_IDS.agentBanner}
      className="panel px-4 py-2.5 text-meta text-ink-muted"
    >
      <b className="text-ink">Run one from your agent:</b> connect the SlideWorks MCP, then ask{' '}
      <code className="font-mono text-[12.5px] text-ink">
        use the sprint-review playbook to build the deck for Sprint 10
      </code>
    </p>
  );
}
