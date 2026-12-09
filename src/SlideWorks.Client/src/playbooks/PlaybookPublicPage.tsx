import { PLAYBOOKS_TEST_IDS } from './testIds';

// /pb/:id, where a playbook's share link leads: for a signed-in person, inside the shell.
// TODO: the playbook's name, prompt and inputs, and "Add to my playbooks".
export function PlaybookPublicPage() {
  return (
    <div data-testid={PLAYBOOKS_TEST_IDS.publicPage}>
      <h1 className="text-lg font-bold text-ink">Playbook</h1>
    </div>
  );
}
