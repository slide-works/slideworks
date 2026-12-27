import { useEffect, useRef, type FunctionComponent } from 'react';
import { createFolder } from '../../../api/deckGroups';
import type { DecksLibraryView, LibraryRow } from '../../../api/types';
import type { Moves } from '../useMoves';
import { FolderNameField } from './FolderNameField';

export type FolderSectionProps = {
  deck: LibraryRow;
  library: DecksLibraryView;
  moves: Moves;
  close(): void;
  reload(): Promise<void>;
};

// The folder part of a row's ⋯ popover: files the deck, in a folder there is or in a new one. A deck inside another
// only says which folder it follows.
export const FolderSection: FunctionComponent<FolderSectionProps> = ({
  deck,
  library,
  moves,
  close,
  reload,
}) => {
  const rows = [...library.decks, ...library.sharedWithMe];
  const select = useRef<HTMLSelectElement>(null);
  // The select loses the focus while it is disabled: after a filing that failed it takes it back.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || moves.busy) return;
    refocus.current = false;
    select.current?.focus();
  });

  if (deck.parentId !== null) {
    // The server sets parentId only when the parent is in the same answer (contract C3).
    const parent = rows.find((row) => row.id === deck.parentId)!;
    const folder = library.folders.find((known) => known.id === parent.folderId);
    return (
      <div data-testid="row-folder" className="grid gap-1">
        <p className="font-semibold">Folder</p>
        <p className="text-ink-muted wrap-anywhere">
          Follows “{parent.title}”{folder ? `, in ${folder.name}` : ''}.
        </p>
      </div>
    );
  }

  const inside = rows.filter((row) => row.parentId === deck.id).length;
  const file = async (folderId: string | null) => {
    const filed = await moves.moveToFolder(deck, folderId);
    if (filed) close();
    return filed;
  };

  return (
    <div data-testid="row-folder" className="grid gap-1.5">
      <p className="font-semibold">
        Folder
        {inside > 0 && (
          <small className="ml-1.5 font-normal text-ink-muted">
            {inside === 1 ? 'Its 1 deck moves too' : `Its ${inside} decks move too`}
          </small>
        )}
      </p>
      <select
        ref={select}
        className="field w-full min-w-0 max-md:min-h-11"
        aria-label={`Folder for ${deck.title}`}
        value={deck.folderId ?? ''}
        disabled={moves.busy}
        onChange={(event) => {
          void file(event.target.value || null);
          refocus.current = true;
        }}
      >
        <option value="">No folder</option>
        {library.folders.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {folder.name}
          </option>
        ))}
      </select>
      <FolderNameField
        label={`New folder for ${deck.title}, then Enter`}
        placeholder="New folder, then Enter"
        busy={moves.busy}
        save={async (name) => {
          const folder = await createFolder(name);
          // A move that worked or failed has read the library again; one that never started hasn't.
          if (!(await file(folder.id))) await reload();
        }}
      />
      {!deck.own && (
        <p className="text-ink-muted">Your folders are your own, so the owner doesn’t see this.</p>
      )}
    </div>
  );
};
