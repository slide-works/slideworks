import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type {
  PlaybookEditorView,
  PlaybookSharingLevel,
  PlaybookSharingView,
  PlaybookTemplateView,
} from '../types';

export type AboutCardProps = { view: PlaybookEditorView; sharing: PlaybookSharingView | null };

const LEVEL: Record<PlaybookSharingLevel, string> = {
  private: 'Private',
  named: 'Named people',
  link: 'Anyone with the link',
};

const REASON = {
  notShared: 'it is not shared with you',
  archived: 'it is archived',
  missing: 'it no longer exists',
} as const;

// "Private", or "Named people · 3": the level and how many people it reaches.
function sharedText(view: PlaybookEditorView) {
  return view.sharing === 'private' ? LEVEL.private : `${LEVEL[view.sharing]} · ${view.sharedWith}`;
}

// The owner's warning (D10) when `sharing` is loaded, else, for a shared playbook, only the reader's own state of its template.
function templateLine(view: PlaybookEditorView, sharing: PlaybookSharingView | null) {
  const warning = sharing?.templateWarning;
  if (warning) {
    const people = warning.people.join(', ');
    return `${people} can't use the template ${warning.templateName}.${warning.canShareTemplate ? '' : ' Ask its owner to share it.'}`;
  }
  const template: PlaybookTemplateView | null = view.template;
  if (sharing === null && template !== null && !template.usable) {
    const why = template.reason === null ? '' : `: ${REASON[template.reason]}`;
    return `You can't use the template ${template.name}${why}.`;
  }
  return null;
}

// The side card: who made it, when, how it is shared. `sharing` is null on a new or shared playbook.
export function AboutCard({ view, sharing }: AboutCardProps) {
  const saved = view.id !== '';
  const warning = templateLine(view, sharing);
  return (
    <aside data-testid={PLAYBOOKS_TEST_IDS.aboutCard} data-playbook={view.id}>
      <h2 className="text-base font-bold text-ink">About this playbook</h2>
      {saved && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-meta">
          <dt className="text-ink-muted">Owner</dt>
          <dd>{view.owner ?? 'You'}</dd>
          <dt className="text-ink-muted">Shared</dt>
          <dd>{sharedText(view)}</dd>
          <dt className="text-ink-muted">Created</dt>
          <dd>{view.created}</dd>
          <dt className="text-ink-muted">Last edit</dt>
          <dd>{view.lastEdit}</dd>
        </dl>
      )}
      {warning !== null && (
        <p
          role="note"
          data-testid="playbook-about-template-warning"
          className="text-meta text-warn"
        >
          {warning}
        </p>
      )}
      <p className="text-meta text-ink-muted">
        Changes reach everyone it&apos;s shared with the next time they run it. There are no
        versions.
      </p>
    </aside>
  );
}
