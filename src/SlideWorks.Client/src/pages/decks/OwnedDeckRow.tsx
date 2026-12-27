import type { LibraryRow } from '../../api/types';
import { DeckThumb } from './DeckThumb';
import { DeckTitleCell } from './DeckTitleCell';
import { rowAttributes, rowClass, type RowProps } from './FamilyRows';
import { LastChangeCell } from './LastChangeCell';
import { PresentLink } from './PresentLink';
import { SharingPill } from './SharingPill';

// One of the presenter's decks. The title opens the deck page.
export function OwnedDeckRow({
  row,
  columns,
  actions,
  toggle,
  indented,
  alone,
  notes,
  menuOpen,
}: RowProps & { row: LibraryRow & { own: true } }) {
  const sharing = (
    // Among the shared decks, which have a column more, the pill may wrap.
    <td
      className={`px-3 py-2 ${columns === 'shared' ? '[&>span]:inline-block [&>span]:rounded-lg [&>span]:whitespace-normal' : ''}`}
    >
      <SharingPill sharing={row.sharing} viewerCount={row.viewerCount} teamCount={row.teamCount} />
    </td>
  );
  return (
    <tr data-testid="deck-row" {...rowAttributes(row, menuOpen)} className={rowClass(indented)}>
      <DeckTitleCell
        title={row.title}
        subtitle={alone === undefined ? row.subtitle : null}
        thumb={<DeckThumb row={row} />}
        to={`/decks/${row.id}`}
        toggle={toggle}
        indented={indented}
        notes={notes}
      />
      {columns === 'shared' && (
        <>
          <td data-label="Owner" className="px-3 py-2 text-ink">
            You
          </td>
          {sharing}
        </>
      )}
      <td
        data-label="Slides"
        className="px-3 py-2 text-right font-mono text-[12.5px] text-ink-muted"
      >
        {row.slideCount}
      </td>
      <LastChangeCell change={row.lastChange} ownDeck />
      {columns === 'own' && sharing}
      <td
        data-testid="deck-updated"
        data-label="Updated"
        className={`px-3 py-2 text-right font-mono text-[12.5px] text-ink-muted ${columns === 'own' ? 'whitespace-nowrap' : ''}`}
      >
        {row.updatedLabel}
      </td>
      <td className="card-actions px-3 py-2">
        <div className="flex flex-wrap items-center gap-1 list:flex-nowrap list:justify-end">
          {actions}
          <PresentLink playUrl={row.playUrl} />
        </div>
      </td>
    </tr>
  );
}
