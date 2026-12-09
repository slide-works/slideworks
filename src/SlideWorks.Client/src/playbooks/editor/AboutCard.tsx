import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView, PlaybookSharingView } from '../types';

export type AboutCardProps = { view: PlaybookEditorView; sharing: PlaybookSharingView | null };

// The side card: who made it, when, how it is shared and the link. `sharing` is null on a new or shared playbook.
// TODO: the facts and the sharing line.
export function AboutCard({ view }: AboutCardProps) {
  return (
    <aside data-testid={PLAYBOOKS_TEST_IDS.aboutCard} data-playbook={view.id}>
      <h2 className="text-base font-bold text-ink">About</h2>
    </aside>
  );
}
