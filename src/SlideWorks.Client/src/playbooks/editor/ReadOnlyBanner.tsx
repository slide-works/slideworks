import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

export type ReadOnlyBannerProps = { view: PlaybookEditorView };

// Shown on a playbook shared with the person: who shared it, and Duplicate to my playbooks.
// TODO: the sentence and the Duplicate button.
export function ReadOnlyBanner({ view }: ReadOnlyBannerProps) {
  return (
    <div data-testid={PLAYBOOKS_TEST_IDS.readOnlyBanner} data-owner={view.owner}>
      <h2 className="text-base font-bold text-ink">Shared with you</h2>
    </div>
  );
}
