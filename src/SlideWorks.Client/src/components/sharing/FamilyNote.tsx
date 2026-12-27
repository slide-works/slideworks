import type { SharingView } from '../../api/types';
import { countOf } from './countOf';
import { shareLabel } from './shareLabel';

// What sharing means for a family: on a parent, that it covers the decks inside; on a deck inside, who already gets in
// through the parent. Any other deck shows nothing.
export function FamilyNote({ decksInside, inside }: Pick<SharingView, 'decksInside' | 'inside'>) {
  if (decksInside === 0 && inside === null) return null;
  return (
    <p
      data-testid="sharing-family-note"
      className="mx-[18px] mb-3 text-meta wrap-anywhere text-ink-muted"
    >
      {inside === null ? parentWords(decksInside) : insideWords(inside)}
    </p>
  );
}

function parentWords(count: number): string {
  const those = count === 1 ? 'that one' : 'those';
  return `This deck holds ${countOf(count, 'deck')}. Whoever can open it can open ${those} too, and any you add later.`;
}

function insideWords({ title, sharing }: NonNullable<SharingView['inside']>): string {
  const { level, viewerCount: people, teamCount: teams } = sharing;
  const who = shareLabel({ level, shared: { people, teams } }).toLowerCase();
  if (title === null) {
    return `This deck is inside a deck that is no longer shared with you, so it is also open to ${who}. To stop that, take it out on the Decks page.`;
  }
  return `This deck is inside "${title}", so it is also open to ${who}.`;
}
