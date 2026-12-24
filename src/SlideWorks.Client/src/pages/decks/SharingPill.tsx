import type { DeckRow } from '../../api/types';
import { countOf } from '../../components/sharing/countOf';

// Who can open a deck shared by name: its teams and viewers. A deck with no teams reads as its viewers alone.
function namedPill(viewers: number, teams: number): string {
  const viewerWords = countOf(viewers, 'viewer');
  if (teams === 0) return viewerWords;
  const teamWords = countOf(teams, 'team');
  return viewers === 0 ? teamWords : `${teamWords} and ${viewerWords}`;
}

// Who can open the deck: Private, Link, or how many teams and named viewers.
export function SharingPill({
  sharing,
  viewerCount,
  teamCount,
}: Pick<DeckRow, 'sharing' | 'viewerCount' | 'teamCount'>) {
  const [label, tone] =
    sharing === 'named'
      ? [namedPill(viewerCount, teamCount), 'bg-ok-soft text-ok']
      : sharing === 'link'
        ? ['Link', 'bg-accent-soft text-accent-dark']
        : ['Private', 'bg-panel-2 text-ink-muted'];
  return (
    <span
      data-testid="deck-sharing"
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${tone}`}
    >
      {label}
    </span>
  );
}
