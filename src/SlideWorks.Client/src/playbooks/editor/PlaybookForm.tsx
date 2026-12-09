import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';

export type PlaybookFormProps = {
  view: PlaybookEditorView;
  isNew: boolean;
  // Replaces the editor's `view`. A new playbook's form also navigates to /playbooks/{id} itself.
  onSaved(next: PlaybookEditorView): void;
};

// The form: name, short name, purpose, template picker, the prompt's Markdown editor and the inputs table; read-only when
// `view.canEdit` is false.
// TODO: the fields, the counter, Save and the conflict card.
export function PlaybookForm({ view, isNew }: PlaybookFormProps) {
  return (
    <form data-testid={PLAYBOOKS_TEST_IDS.form} aria-label={isNew ? 'New playbook' : view.name}>
      <h2 className="text-base font-bold text-ink">Playbook</h2>
    </form>
  );
}
