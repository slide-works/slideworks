import type { DeckRow } from '../../api/types';
import { countOf } from '../../components/sharing/countOf';
import { SHARING_TONE } from './sharingTone';

// Who can open a deck shared by name: its teams and people. A deck with no teams reads as its people alone.
function namedPill(viewers: number, teams: number): string {
  if (viewers === 0 && teams === 0) return 'Only you';
  const peopleWords = countOf(viewers, 'person', 'people');
  if (teams === 0) return peopleWords;
  const teamWords = countOf(teams, 'team');
  return viewers === 0 ? teamWords : `${teamWords} and ${peopleWords}`;
}

// Who can open the deck: Private, Link, or how many teams and people.
export function SharingPill({
  sharing,
  viewerCount,
  teamCount,
}: Pick<DeckRow, 'sharing' | 'viewerCount' | 'teamCount'>) {
  const label =
    sharing === 'named'
      ? namedPill(viewerCount, teamCount)
      : sharing === 'link'
        ? 'Link'
        : 'Private';
  return (
    <span
      data-testid="deck-sharing"
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${SHARING_TONE[sharing]}`}
    >
      {label}
    </span>
  );
}
