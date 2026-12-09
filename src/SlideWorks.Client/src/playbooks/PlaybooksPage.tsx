import { PLAYBOOKS_TEST_IDS } from './testIds';

// /playbooks: the person's own playbooks and "Shared with you".
// TODO: the list, the agent banner, the empty state and Duplicate.
export function PlaybooksPage() {
  return (
    <div data-testid={PLAYBOOKS_TEST_IDS.page}>
      <h1 className="text-lg font-bold text-ink">Playbooks</h1>
    </div>
  );
}
