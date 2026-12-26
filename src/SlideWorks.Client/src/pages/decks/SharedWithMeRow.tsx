import type { SharedDeckRow } from '../../api/types';
import { accessLabel } from '../deck/accessLabel';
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
        to={row.access === 'write' ? `/decks/${row.id}` : row.playUrl}
      />
      <td data-testid="shared-owner" data-label="Owner" className="px-3 py-2 text-ink">
        {row.ownerName}
      </td>
      <td className="px-3 py-2 whitespace-nowrap text-ink">
        <span data-testid="shared-access">{accessLabel(row.access)}</span>
        {row.through !== null && (
          <span data-testid="shared-through" className="block text-xs text-ink-muted">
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
