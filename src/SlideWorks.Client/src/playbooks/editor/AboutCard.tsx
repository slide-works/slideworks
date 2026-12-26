import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView, PlaybookTemplateView } from '../types';
import { VISIBILITY_LABEL } from '../../components/sharing/shareLabel';

export type AboutCardProps = { view: PlaybookEditorView };

const REASON = {
  notShared: 'it is not shared with you',
  archived: 'it is archived',
  missing: 'it no longer exists',
} as const;

// Whoever is reading (owner or not) is told when they cannot use the template.
function templateLine(view: PlaybookEditorView) {
  const template: PlaybookTemplateView | null = view.template;
  if (template !== null && !template.usable) {
    const why = template.reason === null ? '' : `: ${REASON[template.reason]}`;
    return `You can't use the template ${template.name}${why}.`;
  }
  return null;
}

// The side card: who made it, when, and whether it is Private or Public.
export function AboutCard({ view }: AboutCardProps) {
  const saved = view.id !== '';
  const warning = templateLine(view);
  return (
    <aside
      data-testid={PLAYBOOKS_TEST_IDS.aboutCard}
      data-playbook={view.id}
      className="panel grid gap-2 p-3"
    >
      <h2 className="text-base font-bold text-ink">About this playbook</h2>
      {saved && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-meta">
          <dt className="text-ink-muted">Owner</dt>
          <dd>{view.owner ?? 'You'}</dd>
          <dt className="text-ink-muted">Visibility</dt>
          <dd>{VISIBILITY_LABEL[view.visibility]}</dd>
          <dt className="text-ink-muted">Created</dt>
          <dd>{view.created}</dd>
          <dt className="text-ink-muted">Last edit</dt>
          <dd>{view.lastEdit}</dd>
        </dl>
      )}
      {warning !== null && (
        <p
          role="note"
          data-testid={PLAYBOOKS_TEST_IDS.aboutTemplateWarning}
          className="text-meta text-warn"
        >
          {warning}
        </p>
      )}
      <p className="text-meta text-ink-muted">
        Changes reach everyone who can use it the next time they run it. There are no versions.
      </p>
    </aside>
  );
}
