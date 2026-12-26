import type { DeckRow } from '../../api/types';
import { DeckThumb } from './DeckThumb';
import { DeckTitleCell } from './DeckTitleCell';
import { LastChangeCell } from './LastChangeCell';
import { PresentLink } from './PresentLink';
import { SharingPill } from './SharingPill';

// One of the presenter's decks. The title opens the deck page.
export function OwnedDeckRow({ row }: { row: DeckRow }) {
  return (
    <tr
      data-testid="deck-row"
      data-deck-id={row.id}
      className="border-b border-edge last:border-b-0 hover:bg-ground/50"
    >
      <DeckTitleCell
        title={row.title}
        subtitle={row.subtitle}
        thumb={<DeckThumb row={row} />}
        to={`/decks/${row.id}`}
      />
      <td
        data-label="Slides"
        className="px-3 py-2 text-right font-mono text-[12.5px] text-ink-muted"
      >
        {row.slideCount}
      </td>
      <LastChangeCell change={row.lastChange} ownDeck />
      <td className="px-3 py-2">
        <SharingPill
          sharing={row.sharing}
          viewerCount={row.viewerCount}
          teamCount={row.teamCount}
        />
      </td>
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
