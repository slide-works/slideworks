import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { LibraryRow } from '../api/types';
import { NewDeckDialog } from '../look/NewDeckDialog';
import { arrange, titleMatches, type Entry, type Place } from './decks/arrange';
import { ConnectBanner } from './decks/ConnectBanner';
import { DecksEmpty } from './decks/DecksEmpty';
import { DecksHeader } from './decks/DecksHeader';
import { DecksLoading } from './decks/DecksLoading';
import { DecksTable, type DecksTableSection } from './decks/DecksTable';
import { DeleteHost } from './decks/families/DeleteHost';
import { SharedNotice } from './decks/families/SharedNotice';
import type { DeckList, SectionName } from './decks/FamilyRows';
import { useBeside } from './decks/folders/beside';
import { FolderRail } from './decks/folders/FolderRail';
import { RowMenu } from './decks/menu/RowMenu';
import { NoMatch } from './decks/NoMatch';
import { PinButton } from './decks/pins/PinButton';
import { useDeckDrag } from './decks/pins/useDeckDrag';
import { SharedDecksTable } from './decks/SharedDecksTable';
import { useLibrary } from './decks/useLibrary';
import { useMoves } from './decks/useMoves';

const rowKey = (section: SectionName, deckId: string) => `${section}:${deckId}`;

// /decks: the decks library, from GET /api/decks (DecksLibraryView), arranged into pins, families and the folder the
// address names (?folder=<id> or ?folder=none). Search looks through every folder's titles in the browser. "+ New
// deck" opens the New deck dialog, which goes to the new deck's page once it's created; closing the dialog puts focus
// back on "+ New deck".
export function DecksPage() {
  const navigate = useNavigate();
  const { view, failure, reading, rows, reload } = useLibrary();
  // For those that only wait for the read; the folder rail also asks whether it worked.
  const reread = useCallback(async () => {
    await reload();
  }, [reload]);
  const [search, setSearch] = useState('');
  // /decks?template=<ref> opens the New deck dialog on that template. The parameter is read once and removed.
  const [searchParams, setSearchParams] = useSearchParams();
  const [startTemplate, setStartTemplate] = useState(() => searchParams.get('template') || null);
  const [newDeckOpen, setNewDeckOpen] = useState(startTemplate !== null);
  const newDeckButton = useRef<HTMLButtonElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const beside = useBeside();

  // The families the person opened. A search keeps its own choices, so clearing it brings these back.
  const [openFamilies, setOpenFamilies] = useState<ReadonlySet<string>>(new Set());
  const [searchToggles, setSearchToggles] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [closed, setClosed] = useState<ReadonlySet<SectionName>>(new Set());
  const [menu, setMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<LibraryRow | null>(null);

  useEffect(() => {
    if (!searchParams.has('template')) return;
    const rest = new URLSearchParams(searchParams);
    rest.delete('template');
    setSearchParams(rest, { replace: true });
  }, [searchParams, setSearchParams]);

  // The row last pressed, as rowKey names it: a deck can be drawn twice, and a failure goes under the one used.
  const acted = useRef<string | null>(null);
  const press = (event: { target: EventTarget }) => {
    const row = (event.target as Element).closest('tr[data-deck-id]');
    const section = row?.closest<HTMLElement>('[data-section]')?.dataset.section;
    if (row && section)
      acted.current = rowKey(section as SectionName, row.getAttribute('data-deck-id')!);
  };
  // The last failed change. Undo's words go to the notice, beside the button that failed.
  const [failed, setFailed] = useState<{
    deckId: string;
    undo: boolean;
    at: string | null;
  } | null>(null);
  const everyRow = [...rows.own, ...rows.shared];
  const moves = useMoves({
    reload: reread,
    titleOf: (deckId) => everyRow.find((row) => row.id === deckId)?.title ?? '',
    openFamily: (deckId) => {
      setOpenFamilies((was) => new Set(was).add(deckId));
      setSearchToggles((was) => {
        const next = new Map(was);
        next.delete(deckId);
        return next;
      });
    },
    failed: (deckId, undo) => setFailed({ deckId, undo, at: acted.current }),
  });
  useDeckDrag(rootRef, view, moves);

  // A control to focus once no change or read is out, so that the row is where it will stay.
  const toFocus = useRef<{ deckId: string; control: 'menu' | 'pin' } | null>(null);
  const [focusAsked, setFocusAsked] = useState(0);
  const focusRow = useCallback((deckId: string, control: 'menu' | 'pin') => {
    toFocus.current = { deckId, control };
    setFocusAsked((asked) => asked + 1);
  }, []);
  useEffect(() => {
    const wanted = toFocus.current;
    if (!wanted || moves.busy || reading) return;
    toFocus.current = null;
    const testId = wanted.control === 'menu' ? 'row-menu-toggle' : 'pin-toggle';
    const found = [
      ...(rootRef.current?.querySelectorAll(`tr[data-deck-id="${CSS.escape(wanted.deckId)}"]`) ??
        []),
    ].sort(
      (a, b) =>
        Number(a.closest('[data-section="pinned"]') !== null) -
        Number(b.closest('[data-section="pinned"]') !== null),
    );
    // Someone who has moved on since (to the search box, to another row) keeps their place. A control that went with
    // its popover or notice leaves the focus on the body.
    const active = document.activeElement;
    const ours = [...found, rootRef.current?.querySelector('[data-testid="notice-place"]')];
    if (active && active !== document.body && !ours.some((place) => place?.contains(active)))
      return;
    const control = found
      .map((row) => row.querySelector<HTMLElement>(`[data-testid="${testId}"]`))
      .find((element) => element !== null);
    (control ?? searchBox.current)?.focus();
  }, [focusAsked, moves.busy, reading, view]);

  const folder = searchParams.get('folder');
  const place: Place =
    folder === 'none' || view?.folders.some((known) => known.id === folder) ? folder! : 'all';
  const searching = search.trim() !== '';
  const changeSearch = (next: string) => {
    setSearch(next);
    setSearchToggles(new Map());
    setMenu(null);
  };
  const changePlace = (next: Place) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') params.delete('folder');
    else params.set('folder', next);
    setSearchParams(params);
    changeSearch('');
  };

  const { pinned, rest, shared } = arrange<LibraryRow>(rows, { place, search });
  const nothing = !pinned.length && !rest.length && !shared.length;
  const noMatch = view !== null && searching && nothing && everyRow.length > 0;
  const folderName = (id: string | null) =>
    view?.folders.find((known) => known.id === id)?.name ?? null;

  const isOpen = (entry: Entry<LibraryRow>) =>
    entry.kind === 'family' &&
    ((searching ? searchToggles.get(entry.deck.id) : undefined) ??
      (entry.openedBySearch || openFamilies.has(entry.deck.id)));

  // The rows on screen, to say where the notice goes and whether the open popover's row is still there.
  const shown = (section: SectionName, entries: Entry<LibraryRow>[]) =>
    pinned.length && closed.has(section)
      ? []
      : entries.flatMap((entry) => [
          rowKey(section, entry.deck.id),
          ...(entry.kind === 'family' && isOpen(entry)
            ? entry.shown.map((row) => rowKey(section, row.id))
            : []),
        ]);
  const onScreen = [...shown('rest', rest), ...shown('shared', shared), ...shown('pinned', pinned)];
  if (menu !== null && !onScreen.includes(menu)) setMenu(null);
  const noticeAt = onScreen.find((key) => key.endsWith(`:${moves.notice?.deckId}`)) ?? null;

  // Why a change failed, under the row it was about, once the list has been read again so that the row is where it
  // will stay. With the row gone it is fixed to the top of the screen.
  const error = !moves.busy && !(failed?.undo && moves.notice) && failed ? moves.error : null;
  const failedRows =
    error === null ? [] : onScreen.filter((key) => key.endsWith(`:${failed!.deckId}`));
  const errorAt = failedRows.find((key) => key === failed!.at) ?? failedRows.at(0) ?? null;
  const reveal = useCallback((element: HTMLElement | null) => {
    element?.scrollIntoView({ block: 'nearest' });
  }, []);
  const moveError = (
    <p
      ref={reveal}
      role="alert"
      data-testid="decks-move-error"
      className="m-0 min-w-0 flex-1 rounded-panel border border-l-3 border-edge-strong border-l-bad bg-panel px-3 py-2 text-meta wrap-anywhere text-bad"
    >
      {error}
    </p>
  );

  const notice = moves.notice && (
    <div
      data-testid="notice-place"
      className="max-md:fixed max-md:inset-x-2 max-md:bottom-2 max-md:z-30"
    >
      <SharedNotice
        notice={moves.notice}
        busy={moves.busy}
        error={failed?.undo ? moves.error : null}
        undo={() => {
          const { deckId } = moves.notice!;
          void moves.undo().then((undone) => undone && focusRow(deckId, 'menu'));
        }}
        dismiss={() => {
          focusRow(moves.notice!.deckId, 'menu');
          moves.dismiss();
        }}
      />
    </div>
  );

  const list: DeckList = {
    isOpen,
    toggle: (deckId, open) => {
      if (searching) setSearchToggles((was) => new Map(was).set(deckId, open));
      else
        setOpenFamilies((was) => {
          const next = new Set(was);
          if (open) next.add(deckId);
          else next.delete(deckId);
          return next;
        });
    },
    menuOpen: (row, section) => menu === rowKey(section, row.id),
    actions: (row, section) => (
      <>
        <PinButton deck={row} moves={moves} focusRow={focusRow} />
        <RowMenu
          deck={row}
          library={view!}
          moves={moves}
          open={menu === rowKey(section, row.id)}
          onOpen={(open) => setMenu(open ? rowKey(section, row.id) : null)}
          close={() => {
            setMenu(null);
            focusRow(row.id, 'menu');
          }}
          reload={reread}
          onDelete={() => {
            setMenu(null);
            setDeleting(row);
          }}
        />
      </>
    ),
    below: (row, section) => {
      const span = section === 'shared' ? 7 : 6;
      return (
        <>
          {errorAt === rowKey(section, row.id) && (
            <tr className="max-list:border-0!">
              <td colSpan={span} className="card-line list:px-3 list:py-2">
                {moveError}
              </td>
            </tr>
          )}
          {noticeAt === rowKey(section, row.id) && (
            <tr className="max-list:border-0! max-list:p-0!">
              <td colSpan={span} className="list:px-3 list:py-2">
                {notice}
              </td>
            </tr>
          )}
        </>
      );
    },
    folderName: (row) => (searching ? folderName(row.folderId) : null),
  };

  const section = (
    name: 'pinned' | 'rest',
    title: string,
    entries: Entry<LibraryRow>[],
  ): DecksTableSection => ({
    name,
    title: pinned.length ? title : null,
    entries,
    closed: closed.has(name),
    onToggle: () =>
      setClosed((was) => {
        const next = new Set(was);
        if (!next.delete(name)) next.add(name);
        return next;
      }),
  });
  const sections = [
    section('pinned', 'Pinned', pinned),
    section('rest', place === 'all' ? 'Everything else' : (folderName(place) ?? 'No folder'), rest),
  ].filter((each) => each.entries.length > 0);

  return (
    <section
      ref={rootRef}
      data-testid="decks-page"
      className="grid grid-cols-1 gap-5"
      onPointerDownCapture={press}
      onClickCapture={press}
    >
      {view?.connect.show && <ConnectBanner mcpUrl={view.connect.mcpUrl} />}

      <DecksHeader
        deckCount={view ? rows.own.filter((row) => titleMatches(row, search)).length : null}
        search={search}
        searchRef={searchBox}
        onSearch={changeSearch}
        newDeck={
          <button
            type="button"
            ref={newDeckButton}
            data-testid="new-deck"
            className="btn-primary py-1.5"
            aria-haspopup="dialog"
            onClick={() => setNewDeckOpen(true)}
          >
            + New deck
          </button>
        }
      />

      <NewDeckDialog
        open={newDeckOpen}
        initialTemplate={startTemplate}
        onClose={() => {
          setNewDeckOpen(false);
          setStartTemplate(null);
          newDeckButton.current?.focus();
        }}
        onCreated={(created) => navigate(`/decks/${created.id}`)}
      />

      {failure !== null && (
        <p role="alert" data-testid="decks-error" className="panel px-4 py-3 text-meta text-bad">
          {failure}
        </p>
      )}
      {error !== null && errorAt === null && (
        <div className="fixed inset-x-2 top-2 z-30 mx-auto flex max-w-130 items-start gap-1 rounded-panel bg-panel shadow-lg">
          {moveError}
          <button
            type="button"
            className="btn-ghost min-h-11 min-w-11 border-transparent px-1.5"
            aria-label="Dismiss the error"
            onClick={() => setFailed(null)}
          >
            ✕
          </button>
        </div>
      )}

      {view === null && failure === null && <DecksLoading />}

      {view && (
        <div className={`flex gap-5 ${beside ? 'items-start' : 'flex-col'}`}>
          {(everyRow.length > 0 || view.folders.length > 0) && (
            <FolderRail
              library={view}
              place={place}
              searching={searching}
              onPlace={changePlace}
              reload={reload}
            />
          )}
          <div className={`grid min-w-0 grid-cols-1 gap-5 ${beside ? 'flex-1' : ''}`}>
            {view.decks.length === 0 && place === 'all' && !noMatch && <DecksEmpty />}
            {sections.length > 0 && <DecksTable sections={sections} list={list} />}
            {nothing && !searching && place !== 'all' && (
              <p data-testid="folder-empty" className="panel px-4 py-8 text-center text-ink-muted">
                {beside
                  ? 'Nothing in this folder yet. Drag a deck here, or use ⋯ on a deck.'
                  : 'Nothing here yet. Use ⋯ on a deck to move it here.'}
              </p>
            )}
            {shared.length > 0 && <SharedDecksTable entries={shared} list={list} />}
            {noticeAt === null && notice}
            {noMatch && (
              <NoMatch
                search={search.trim()}
                onClear={() => {
                  changeSearch('');
                  searchBox.current?.focus();
                }}
              />
            )}
          </div>
        </div>
      )}

      {view && deleting && (
        <DeleteHost
          deck={everyRow.find((row) => row.id === deleting.id) ?? deleting}
          library={view}
          reload={reread}
          onCancel={() => {
            setDeleting(null);
            focusRow(deleting.id, 'menu');
          }}
          onDeleted={() => {
            setDeleting(null);
            void reload();
            searchBox.current?.focus();
          }}
        />
      )}
    </section>
  );
}
