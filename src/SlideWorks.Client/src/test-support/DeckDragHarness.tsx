import { useRef } from 'react';
import type { DecksLibraryView, LibraryRow } from '../api/types';
import { rowAttributes } from '../pages/decks/FamilyRows';
import { useDeckDrag } from '../pages/decks/pins/useDeckDrag';
import type { Moves } from '../pages/decks/useMoves';

type DeckDragHarnessProps = {
  library: DecksLibraryView;
  busy?: boolean;
  // Each move the hook asks for: its name, the deck's id and where to.
  onMove(move: string): void;
};

// useDeckDrag over folder buttons and rows with C9's attributes. A pinned deck has a second row, as on the page.
export function DeckDragHarness({ library, busy = false, onMove }: DeckDragHarnessProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const record = (name: string) => (deck: LibraryRow, to: string | null) => {
    onMove(`${name} ${deck.id} ${to}`);
    return Promise.resolve(true);
  };
  const moves: Moves = {
    putInside: record('putInside'),
    takeOut: record('takeOut'),
    moveToFolder: record('moveToFolder'),
    setPinned: () => Promise.resolve(true),
    undo: () => Promise.resolve(true),
    dismiss: () => {},
    busy,
    notice: null,
    error: null,
  };
  useDeckDrag(rootRef, library, moves);

  const rows: LibraryRow[] = [
    ...library.decks.map((row) => ({ ...row, own: true as const })),
    ...library.sharedWithMe.map((row) => ({ ...row, own: false as const })),
  ];
  const drawn = [
    ...rows.filter((row) => row.pinned).map((row) => ({ row, key: `pinned:${row.id}` })),
    ...rows.map((row) => ({ row, key: row.id })),
  ];
  return (
    <div>
      <p>A piece of text outside the decks</p>
      <div ref={rootRef} data-testid="drag-root">
        <button type="button">All decks</button>
        {library.folders.map((folder) => (
          <button type="button" key={folder.id} data-folder-drop={folder.id}>
            {folder.name}
          </button>
        ))}
        <button type="button" data-folder-drop="none">
          No folder
        </button>
        <table>
          <tbody>
            {drawn.map(({ row, key }) => (
              <tr key={key} {...rowAttributes(row, false)}>
                <td>
                  <a href="#deck" draggable={false}>
                    {row.title}
                  </a>
                </td>
                <td>{row.slideCount} slides</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>Outside the page</p>
    </div>
  );
}
