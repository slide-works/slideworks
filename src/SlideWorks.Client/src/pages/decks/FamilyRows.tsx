import type { ReactNode } from 'react';
import type { LibraryRow } from '../../api/types';
import type { Entry } from './arrange';
import { OwnedDeckRow } from './OwnedDeckRow';
import { SharedWithMeRow } from './SharedWithMeRow';

export type SectionName = 'pinned' | 'rest' | 'shared';

// What the tables ask the page for, row by row.
export type DeckList = {
  isOpen(entry: Entry<LibraryRow>): boolean;
  toggle(deckId: string, open: boolean): void;
  // The row's pin button and ⋯ popover.
  actions(row: LibraryRow, section: SectionName): ReactNode;
  menuOpen(row: LibraryRow, section: SectionName): boolean;
  // What goes under the row.
  below(row: LibraryRow, section: SectionName): ReactNode;
  // The folder's name, said only during a search.
  folderName(row: LibraryRow): string | null;
};

// What a row is given, whoever's deck it is.
export type RowProps = {
  // Which table's columns to fill.
  columns: 'own' | 'shared';
  actions: ReactNode;
  toggle?: ReactNode;
  indented?: boolean;
  // "in {title}", on a pinned deck inside another.
  alone?: string;
  notes?: ReactNode;
  menuOpen?: boolean;
};

// The attributes every row carries for dragging and for finding it. A row that can't be dragged while its popover is
// open lets the popover's text field select text.
export function rowAttributes(row: LibraryRow, menuOpen: boolean | undefined) {
  const holds =
    row.parentId === null &&
    !(row.own && row.hiddenParentId !== null) &&
    (row.own || row.access === 'write');
  return {
    'data-deck-id': row.id,
    'data-deck-drop': holds ? true : undefined,
    draggable: row.own ? !menuOpen : undefined,
  };
}

export function rowClass(indented: boolean | undefined) {
  return `border-b border-edge hover:bg-ground/50 [tbody:last-of-type>&:last-child]:border-b-0 ${indented ? 'max-list:pl-6!' : ''}`;
}

const PILL = 'rounded-md bg-accent-soft px-1.5 text-xs text-accent-dark wrap-anywhere';

function Row({ row, ...props }: RowProps & { row: LibraryRow }) {
  return row.own ? <OwnedDeckRow row={row} {...props} /> : <SharedWithMeRow row={row} {...props} />;
}

type FamilyRowsProps = {
  entry: Entry<LibraryRow>;
  section: SectionName;
  list: DeckList;
  // True when the table holds a family, so that every title lines up after the toggle.
  spaced: boolean;
};

// One entry of the arranged library: a deck, with the decks inside it when its family is open.
export function FamilyRows({ entry, section, list, spaced }: FamilyRowsProps) {
  const columns = section === 'shared' ? 'shared' : 'own';
  const { deck } = entry;
  const inside = entry.kind === 'family' ? entry.inside.length : 0;
  const open = entry.kind === 'family' && inside > 0 && list.isOpen(entry);
  const folder = list.folderName(deck);
  const newer = entry.kind === 'family' ? entry.newerInside : null;
  const hidden = deck.own && deck.hiddenParentId !== null;

  const toggle = inside ? (
    // It is the only way to open a parent: for a finger 44 px each way, the margins keeping its place in the row.
    <button
      type="button"
      data-testid="family-toggle"
      className="h-8 w-6 shrink-0 cursor-pointer pointer-coarse:-mx-2.5 pointer-coarse:-my-1.5 pointer-coarse:h-11 pointer-coarse:w-11 rounded-md text-ink-muted hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent"
      aria-expanded={open}
      aria-label={`Decks inside ${deck.title}`}
      onClick={() => list.toggle(deck.id, !open)}
    >
      <span aria-hidden className={`inline-block ${open ? 'rotate-90' : ''}`}>
        ▸
      </span>
    </button>
  ) : spaced ? (
    <span className="w-6 shrink-0" />
  ) : undefined;

  return (
    <>
      <Row
        row={deck}
        columns={columns}
        toggle={toggle}
        alone={entry.kind === 'alone' ? entry.parentTitle : undefined}
        menuOpen={list.menuOpen(deck, section)}
        actions={list.actions(deck, section)}
        notes={
          (inside > 0 || folder !== null || hidden || entry.kind === 'alone') && (
            <>
              {entry.kind === 'alone' && <span className={PILL}>in {entry.parentTitle}</span>}
              {inside > 0 && (
                <span data-testid="family-count" className={`${PILL} lg:whitespace-nowrap`}>
                  {inside} inside{newer && `, ${newer.updatedLabel}`}
                </span>
              )}
              {folder !== null && (
                <span
                  data-testid="deck-folder"
                  className="rounded-md border border-edge-strong px-1.5 text-xs text-ink-muted wrap-anywhere"
                >
                  {folder}
                </span>
              )}
              {hidden && (
                <span data-testid="deck-hidden-parent" className="text-xs text-ink-muted">
                  Inside a deck that is no longer shared with you
                </span>
              )}
            </>
          )
        }
      />
      {list.below(deck, section)}
      {open &&
        entry.kind === 'family' &&
        entry.shown.map((row) => (
          <FamilyRow key={row.id} row={row} section={section} list={list} />
        ))}
    </>
  );
}

function FamilyRow({
  row,
  section,
  list,
}: {
  row: LibraryRow;
  section: SectionName;
  list: DeckList;
}) {
  return (
    <>
      <Row
        row={row}
        columns={section === 'shared' ? 'shared' : 'own'}
        indented
        menuOpen={list.menuOpen(row, section)}
        actions={list.actions(row, section)}
      />
      {list.below(row, section)}
    </>
  );
}
