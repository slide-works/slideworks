import type { LibraryRow } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { AccessPill } from '../deck/AccessPill';
import { DeckThumb } from './DeckThumb';
import { DeckTitleCell } from './DeckTitleCell';
import { rowAttributes, rowClass, type RowProps } from './FamilyRows';
import { LastChangeCell } from './LastChangeCell';
import { PresentLink } from './PresentLink';
import { breaksLongWords } from './LedgerHead';

// A deck someone shared with the signed-in person. The title opens the deck page when they can edit it, the
// player when they can only view it. Among the presenter's own decks, the owner goes under the title and the access
// where their rows show sharing.
export function SharedWithMeRow({
  row,
  columns,
  actions,
  toggle,
  indented,
  alone,
  notes,
  menuOpen,
}: RowProps & { row: LibraryRow & { own: false } }) {
  const owner = (
    <span className="flex items-center gap-2">
      <Avatar avatar={row.ownerAvatar} testId="shared-owner-avatar" />
      <span data-testid="shared-owner" className={`min-w-0 ${breaksLongWords(row.ownerName)}`}>
        {row.ownerName}
      </span>
    </span>
  );
  const access = (
    <td className="px-3 py-2 text-ink">
      {/* The pill stays whole; "Through {team}" under it may wrap. */}
      <span className="whitespace-nowrap">
        <AccessPill access={row.access} testId="shared-access" />
      </span>
      {row.through !== null && (
        <span
          data-testid="shared-through"
          className={`mt-0.5 block text-xs text-ink-muted ${breaksLongWords(row.through)}`}
        >
          Through {row.through}
        </span>
      )}
    </td>
  );
  const described = alone === undefined ? row.subtitle : null;
  // Among the presenter's own decks no column says whose this is, so the line under the title does.
  const subtitle =
    columns === 'own' ? (
      <>
        <span data-testid="shared-owner" className="text-ink-muted">
          {row.ownerName}
        </span>
        {described && ` · ${described}`}
      </>
    ) : (
      described
    );
  return (
    <tr data-testid="shared-row" {...rowAttributes(row, menuOpen)} className={rowClass(indented)}>
      <DeckTitleCell
        title={row.title}
        subtitle={subtitle}
        owner={columns === 'own' ? row.ownerName : undefined}
        thumb={<DeckThumb row={row} />}
        to={row.access === 'write' ? `/decks/${row.id}` : row.playUrl}
        toggle={toggle}
        indented={indented}
        notes={notes}
      />
      {columns === 'shared' && (
        <>
          <td data-label="Owner" className="px-3 py-2 text-ink">
            {owner}
          </td>
          {access}
        </>
      )}
      <td
        data-label="Slides"
        className="px-3 py-2 text-right font-mono text-[12.5px] text-ink-muted"
      >
        {row.slideCount}
      </td>
      <LastChangeCell change={row.lastChange} ownDeck={false} />
      {columns === 'own' && access}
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
