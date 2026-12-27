import type { DeckPageView } from '../../api/types';
import { shareLabel } from '../../components/sharing/shareLabel';

// Who can open the deck, in the deck page's words.
export function sharingLabel({ level, viewerCount, teamCount }: DeckPageView['sharing']): string {
  const label = shareLabel({ level, shared: { people: viewerCount, teams: teamCount } });
  return level === 'named' && viewerCount + teamCount > 0 ? `Shared with ${label}` : label;
}
