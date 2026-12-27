import { useEffect, useRef, useState, useSyncExternalStore, type FunctionComponent } from 'react';
import { createFolder, renameFolder } from '../../../api/deckGroups';
import type { DeckFolderView, DecksLibraryView, LibraryRow } from '../../../api/types';
import { countsOf, type Place } from '../arrange';
import { FolderActions } from './FolderActions';
import { FolderNameField } from './FolderNameField';

export type FolderRailProps = {
  library: DecksLibraryView;
  place: Place;
  searching: boolean;
  onPlace(place: Place): void;
  reload(): Promise<void>;
};

// The page puts the rail beside the list from this width, where the tables no longer scroll sideways.
const BESIDE_QUERY = '(width >= 68rem)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(BESIDE_QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

const useBeside = () =>
  useSyncExternalStore(subscribe, () => window.matchMedia(BESIDE_QUERY).matches);

const OPTION =
  'flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-meta font-medium text-ink-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-[current=true]:bg-accent-soft aria-[current=true]:text-accent-dark';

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

  const counts = countsOf<LibraryRow>(
    library.decks.map((row) => ({ ...row, own: true })),
    library.sharedWithMe.map((row) => ({ ...row, own: false })),
  );
  const countIn = (folderId: string) => counts.byFolder[folderId] ?? 0;
  const open = library.folders.find((folder) => folder.id === place);

  const choose = (next: Place) => {
    setRenaming(null);
    setNaming(false);
    onPlace(next);
  };

  const create = async (name: string) => {
    const folder = await createFolder(name);
    await reload();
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
      onClick={() => choose(id)}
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
      className={`${OPTION} text-accent! max-md:min-h-11`}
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
      className="grid min-w-0 content-start gap-1 min-[68rem]:sticky min-[68rem]:top-[4.5rem] min-[68rem]:max-h-[calc(100dvh-5.5rem)] min-[68rem]:w-52 min-[68rem]:shrink-0 min-[68rem]:overflow-y-auto min-[68rem]:p-0.5"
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
                onChange={(event) => choose(event.target.value)}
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
