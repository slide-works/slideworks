import type { SharingSummary } from '../../api/types';
import { shareLabel } from './shareLabel';

// Who a parent is open to, in the middle of a sentence: "anyone with the link", or "2 teams and 3 people".
export function openTo({ level, viewerCount, teamCount }: SharingSummary): string {
  return shareLabel({ level, shared: { people: viewerCount, teams: teamCount } }).toLowerCase();
}
