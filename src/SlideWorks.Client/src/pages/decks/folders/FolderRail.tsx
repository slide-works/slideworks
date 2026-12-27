import { useEffect, useRef, useState, type FunctionComponent } from 'react';
import { createFolder, renameFolder } from '../../../api/deckGroups';
import { libraryLists, type DeckFolderView, type DecksLibraryView } from '../../../api/types';
import { countsOf, type Place } from '../arrange';
import { useBeside } from './beside';
import { FolderActions } from './FolderActions';
import { FolderNameField } from './FolderNameField';

export type FolderRailProps = {
  library: DecksLibraryView;
  place: Place;
  searching: boolean;
  onPlace(place: Place): void;
  // False when the list couldn't be read.
  reload(): Promise<boolean | void>;
};

const OPTION =
  'flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-meta font-medium text-ink-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-[current=true]:bg-accent-soft aria-[current=true]:text-accent-dark pointer-coarse:min-h-11';

// The folders with their counts, "+ New folder", and the open folder's ⋯. A list beside the decks on a wide screen, a
// select above them on a narrower one.
export const FolderRail: FunctionComponent<FolderRailProps> = ({
  library,
  place,
  searching,
  onPlace,
  reload,
}) => {
  const beside = useBeside();
  const [naming, setNaming] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);

  // Where the focus goes once it is drawn: a place, the new folder button or the open folder's ⋯.
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    const to = wanted.current;
    if (to === null) return;
    const selector =
      to === 'new-folder'
        ? '[data-testid="folder-new"]'
        : to === 'actions'
          ? '[data-testid="folder-actions"]'
          : to !== place
            ? null
            : beside
              ? `[data-place="${CSS.escape(to)}"]`
              : 'select';
    const found = selector && root.current?.querySelector<HTMLElement>(selector);
    if (!found) return;
    wanted.current = null;
    found.focus();
  });

  const { own, shared } = libraryLists(library);
  const counts = countsOf(own, shared);
  const countIn = (folderId: string) => counts.byFolder[folderId] ?? 0;
  const open = library.folders.find((folder) => folder.id === place);

  const choose = (next: Place) => {
    setRenaming(null);
    setNaming(false);
    onPlace(next);
  };

  // How many places the person has chosen.
  const picks = useRef(0);
  const pick = (next: Place) => {
    picks.current += 1;
    wanted.current = null;
    choose(next);
  };

  // The new folder opens when the list that holds it is read, unless the person has gone elsewhere by then. A wish
  // kept after a failed read would move them there at some later read.
  const create = async (name: string) => {
    const before = picks.current;
    const folder = await createFolder(name);
    const read = await reload();
    const active = document.activeElement;
    const elsewhere = active !== document.body && !root.current?.contains(active);
    if (picks.current !== before || elsewhere) return setNaming(false);
    if (read === false) {
      wanted.current = 'new-folder';
      return setNaming(false);
    }
    wanted.current = folder.id;
    choose(folder.id);
  };

  const closeRename = () => {
    wanted.current = 'actions';
    setRenaming(null);
  };

  const rename = async (folder: DeckFolderView, name: string) => {
    if (name !== folder.name) {
      await renameFolder(folder.id, name);
      await reload();
    }
    closeRename();
  };

  const renameField = open && renaming === open.id && (
    <FolderNameField
      label={`Rename folder ${open.name}`}
      initial={open.name}
      focused
      save={(name) => rename(open, name)}
      onCancel={closeRename}
    />
  );

  const actions = (folder: DeckFolderView) => (
    <FolderActions
      key={folder.id}
      folder={folder}
      count={countIn(folder.id)}
      onRename={() => setRenaming(folder.id)}
      onDeleted={() => {
        wanted.current = 'all';
        choose('all');
        void reload();
      }}
    />
  );

  const option = (id: Place, name: string, count: number, drop?: string) => (
    <button
      type="button"
      className={OPTION}
      aria-current={!searching && place === id ? 'true' : undefined}
      data-testid="folder-option"
      data-place={id}
      data-folder-drop={drop}
      onClick={() => pick(id)}
    >
      <span className="min-w-0 wrap-anywhere">{name}</span>
      <span className="text-xs tabular-nums">{count}</span>
    </button>
  );

  const newFolder = naming ? (
    <FolderNameField
      label="New folder name"
      placeholder="Folder name"
      focused
      save={create}
      onCancel={() => {
        wanted.current = 'new-folder';
        setNaming(false);
      }}
    />
  ) : (
    <button
      type="button"
      className={`${OPTION} text-accent!`}
      data-testid="folder-new"
      onClick={() => setNaming(true)}
    >
      + New folder
    </button>
  );

  return (
    <nav
      ref={root}
      aria-label="Folders"
      data-testid="folder-rail"
      className={`grid min-w-0 content-start gap-1 ${beside ? 'sticky top-[4.5rem] max-h-[calc(100dvh-5.5rem)] w-52 shrink-0 overflow-y-auto p-0.5' : ''}`}
    >
      {beside ? (
        <>
          <ul className="grid gap-px">
            <li>{option('all', 'All decks', counts.all)}</li>
            {library.folders.map((folder, index) => (
              <li
                key={folder.id}
                className={`flex min-w-0 items-center gap-1 ${index === 0 ? 'mt-2 border-t border-edge-strong pt-2' : ''}`}
              >
                {folder === open && renameField ? (
                  renameField
                ) : (
                  <>
                    {option(folder.id, folder.name, countIn(folder.id), folder.id)}
                    {folder === open && actions(folder)}
                  </>
                )}
              </li>
            ))}
            <li>{option('none', 'No folder', counts.none, 'none')}</li>
          </ul>
          <div className="border-t border-edge-strong pt-1">{newFolder}</div>
        </>
      ) : (
        <>
          {renameField || (
            <div className="flex min-w-0 items-center gap-2">
              <select
                className="field min-h-11 w-full min-w-0 flex-1"
                aria-label="Folder"
                value={searching ? '' : place}
                onChange={(event) => pick(event.target.value)}
              >
                {/* A search looks in every folder, so none is open, and each can be chosen. */}
                {searching && (
                  <option value="" disabled>
                    Every folder
                  </option>
                )}
                <option value="all">All decks ({counts.all})</option>
                {library.folders.map((folder) => (
                  <option key={folder.id} value={folder.id}>
                    {folder.name} ({countIn(folder.id)})
                  </option>
                ))}
                <option value="none">No folder ({counts.none})</option>
              </select>
              {open && actions(open)}
            </div>
          )}
          {newFolder}
        </>
      )}
    </nav>
  );
};
