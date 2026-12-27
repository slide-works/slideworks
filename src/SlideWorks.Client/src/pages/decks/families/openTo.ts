import { shareLabel } from '../../../components/sharing/shareLabel';
import type { SharingSummary } from '../../../api/types';

// Who a parent is open to, in the middle of a sentence: "anyone with the link", or "2 teams and 3 people".
export function openTo({ level, viewerCount, teamCount }: SharingSummary): string {
  if (level === 'link') return 'anyone with the link';
  return shareLabel({ level, shared: { people: viewerCount, teams: teamCount } });
}
