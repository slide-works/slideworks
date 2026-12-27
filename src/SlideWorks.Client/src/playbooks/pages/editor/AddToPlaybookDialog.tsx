import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { getPlaybook, listPlaybooks, playbookFailure, savePlaybook } from '../../api';
import { PARTS_LIMIT, draftPartsOf, writeParts } from '../../editor/parts/partsModel';
import type { PlaybookRowView } from '../../types';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

export type AddToPlaybookDialogProps = {
  pageId: string;
  // The person's own playbooks already known to use the page.
  usedIn: readonly string[];
  onAdded(): void;
  onClose(): void;
};

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; rows: PlaybookRowView[] }
  | { kind: 'failed'; message: string };

const HAS_PAGE = 'Already has this page';
const FULL = 'Full: 20 parts';
const STALE = 'revision_stale';

const partCount = (row: PlaybookRowView) => row.parts.pages + (row.parts.ownText ? 1 : 0);

// "Add to a playbook…": the playbooks the person can edit, searched by name. Choosing one reads it and saves it again with
// the page as its last part.
export function AddToPlaybookDialog({
  pageId,
  usedIn,
  onAdded,
  onClose,
}: AddToPlaybookDialogProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);
  // Found out on reading a playbook the list didn't say it about.
  const [refused, setRefused] = useState<Readonly<Record<string, string>>>({});
  const searchBox = useRef<HTMLInputElement>(null);
  const openLink = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    let live = true;
    listPlaybooks().then(
      (view) => {
        const all = [...view.mine, ...view.sharedWithMe, ...view.public];
        if (live) setLoad({ kind: 'loaded', rows: all.filter((row) => row.canEdit) });
      },
      (failure: unknown) => {
        if (live) setLoad({ kind: 'failed', message: playbookFailure(failure).message });
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const loaded = load.kind === 'loaded';
  useEffect(() => searchBox.current?.focus(), [loaded]);
  useEffect(() => openLink.current?.focus(), [added]);

  const why = (row: PlaybookRowView) => {
    if (usedIn.includes(row.id)) return HAS_PAGE;
    return refused[row.id] ?? (partCount(row) >= PARTS_LIMIT ? FULL : null);
  };

  const add = async (row: PlaybookRowView) => {
    if (busy || why(row) !== null) return;
    setBusy(true);
    setError(null);
    try {
      const view = await getPlaybook(row.id);
      const has = view.parts.some((part) => part.pageId === pageId);
      if (has || view.parts.length >= PARTS_LIMIT) {
        setRefused((known) => ({ ...known, [row.id]: has ? HAS_PAGE : FULL }));
        return;
      }
      await savePlaybook(view.id, {
        name: view.name,
        shortName: view.shortName,
        purpose: view.purpose,
        template: view.template?.ref ?? null,
        prompt: view.prompt,
        inputs: view.inputs,
        parts: [...writeParts(draftPartsOf(view)), { kind: 'page', pageId }],
        revision: view.revision,
      });
      setAdded({ id: view.id, name: view.name });
      onAdded();
    } catch (failure) {
      const { error: code, message } = playbookFailure(failure);
      setError(
        code === STALE
          ? `${row.name} changed while the page was being added. Choose it again.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  };

  const needle = search.trim().toLowerCase();
  const found =
    load.kind === 'loaded'
      ? load.rows.filter((row) =>
          [row.name, row.shortName].some((text) => text.toLowerCase().includes(needle)),
        )
      : [];

  return (
    <ModalDialog
      labelledBy="add-to-playbook-title"
      describedBy="add-to-playbook-title"
      testId={PAGE_EDITOR_TEST_IDS.addToPlaybookDialog}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="grid max-h-[calc(100dvh-3rem)] grid-cols-1 content-start gap-3 overflow-y-auto p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="add-to-playbook-title" className="min-w-0 text-base font-bold text-ink">
            Add to a playbook
          </h2>
          <button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        {added !== null ? (
          <div role="status" className="grid justify-items-start gap-2">
            <p className="text-meta wrap-anywhere text-ink">Added to {added.name}.</p>
            <Link
              ref={openLink}
              to={`/playbooks/${encodeURIComponent(added.id)}`}
              className="btn-primary"
            >
              Open playbook
            </Link>
          </div>
        ) : (
          <>
            {load.kind === 'loading' && <p className="text-meta text-ink-muted">Loading…</p>}
            {load.kind === 'failed' && (
              <p role="alert" className="text-meta text-bad">
                {load.message}
              </p>
            )}
            {load.kind === 'loaded' && load.rows.length === 0 && (
              <div className="grid justify-items-start gap-2">
                <p className="text-meta text-ink-muted">You have no playbooks you can edit yet.</p>
                <Link to="/playbooks/new" className="btn-primary">
                  New playbook
                </Link>
              </div>
            )}
            {load.kind === 'loaded' && load.rows.length > 0 && (
              <>
                <input
                  ref={searchBox}
                  type="search"
                  className="field"
                  aria-label="Search playbooks"
                  placeholder="Search playbooks"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {error !== null && (
                  <p role="alert" className="text-meta text-bad">
                    {error}
                  </p>
                )}
                {found.length === 0 && (
                  <p className="text-meta text-ink-muted">No playbook matches.</p>
                )}
                <ul className="grid max-h-80 grid-cols-1 gap-1 overflow-y-auto p-0.5">
                  {found.map((row) => {
                    const off = why(row);
                    return (
                      <li key={row.id}>
                        {/* aria-disabled, so that the button keeps focus while its save runs. */}
                        <button
                          type="button"
                          className="btn-off grid min-h-11 w-full cursor-pointer grid-cols-1 rounded-panel border border-edge px-3 py-2 text-left text-meta wrap-anywhere hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent"
                          aria-disabled={off !== null || busy}
                          onClick={() => void add(row)}
                        >
                          <b className="text-ink">{row.name}</b>
                          <span className="text-ink-muted">
                            {[row.shortName, row.owner && `by ${row.owner}`, off]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}
