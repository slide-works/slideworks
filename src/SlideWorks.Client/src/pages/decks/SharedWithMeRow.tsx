import type { SharedDeckRow } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { AccessPill } from '../deck/AccessPill';
import { DeckThumb } from './DeckThumb';
import { DeckTitleCell } from './DeckTitleCell';
import { LastChangeCell } from './LastChangeCell';
import { PresentLink } from './PresentLink';

// A deck someone shared with the signed-in person. The title opens the deck page when they can edit it, the
// player when they can only view it.
export function SharedWithMeRow({ row }: { row: SharedDeckRow }) {
  return (
    <tr
      data-testid="shared-row"
      data-deck-id={row.id}
      className="border-b border-edge last:border-b-0 hover:bg-ground/50"
    >
      <DeckTitleCell
        title={row.title}
        subtitle={row.subtitle}
        thumb={<DeckThumb row={row} />}
        to={row.access === 'write' ? `/decks/${row.id}` : row.playUrl}
      />
      <td data-label="Owner" className="px-3 py-2 text-ink">
        <span className="flex items-center gap-2">
          <Avatar avatar={row.ownerAvatar} testId="shared-owner-avatar" />
          <span data-testid="shared-owner" className="min-w-0">
            {row.ownerName}
          </span>
        </span>
      </td>
      <td className="px-3 py-2 whitespace-nowrap text-ink">
        <AccessPill access={row.access} testId="shared-access" />
        {row.through !== null && (
          <span data-testid="shared-through" className="mt-0.5 block text-xs text-ink-muted">
            Through {row.through}
          </span>
        )}
      </td>
      <td
        data-label="Slides"
        className="px-3 py-2 text-right font-mono text-[12.5px] text-ink-muted"
      >
        {row.slideCount}
      </td>
      <LastChangeCell change={row.lastChange} ownDeck={false} />
      <td
        data-testid="deck-updated"
        data-label="Updated"
        className="px-3 py-2 text-right font-mono text-[12.5px] whitespace-nowrap text-ink-muted"
      >
        {row.updatedLabel}
      </td>
      <td className="card-actions px-3 py-2 text-right">
        <PresentLink playUrl={row.playUrl} />
      </td>
    </tr>
  );
}
