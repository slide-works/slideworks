import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLooks } from '../look/useLooks';
import { duplicatePlaybook, listPlaybooks, playbookFailure } from './api';
import { NoticeBanner } from './list/NoticeBanner';
import { AgentBanner } from './list/AgentBanner';
import { PlaybookTable } from './list/PlaybookTable';
import { PlaybooksEmpty } from './list/PlaybooksEmpty';
import { PLAYBOOKS_TEST_IDS } from './testIds';
import type { PlaybookRowView, PlaybooksView } from './types';

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: PlaybooksView }
  | { kind: 'failed'; message: string };

const matches = (row: PlaybookRowView, needle: string) =>
  [row.name, row.shortName, row.purpose].some((text) => text.toLowerCase().includes(needle));

// /playbooks: the person's own playbooks, "Shared with you" and "Public", with what a playbook is, search and Duplicate.
export function PlaybooksPage() {
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [search, setSearch] = useState('');
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  const looks = useLooks();

  const read = useCallback(
    () =>
      listPlaybooks().then(
        (view) => setLoad({ kind: 'loaded', view }),
        (error: unknown) => setLoad({ kind: 'failed', message: playbookFailure(error).message }),
      ),
    [],
  );

  useEffect(() => {
    void read();
  }, [read]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    void read();
  };

  const duplicate = async (row: PlaybookRowView) => {
    setDuplicating(true);
    setDuplicateError(null);
    try {
      const copy = await duplicatePlaybook(row.id);
      navigate(`/playbooks/${encodeURIComponent(copy.id)}`);
    } catch (error) {
      setDuplicateError(playbookFailure(error).message);
      setDuplicating(false);
    }
  };

  const view = load.kind === 'loaded' ? load.view : null;
  const needle = search.trim().toLowerCase();
  const mine = view ? view.mine.filter((row) => matches(row, needle)) : [];
  const shared = view ? view.sharedWithMe.filter((row) => matches(row, needle)) : [];
  const other = view ? view.public.filter((row) => matches(row, needle)) : [];
  const found = mine.length + shared.length + other.length;
  const none =
    view !== null && view.mine.length + view.sharedWithMe.length + view.public.length === 0;

  return (
    <section data-testid={PLAYBOOKS_TEST_IDS.page} className="grid grid-cols-1 gap-5">
      <div className="grid gap-1.5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold tracking-tight text-ink">Playbooks</h1>
          {view && (
            <div className="ml-auto flex flex-wrap items-center gap-3">
              <input
                type="search"
                aria-label="Search playbooks"
                placeholder="Search playbooks"
                className="field w-full py-1.5 sm:w-56"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <Link
                to="/playbooks/new"
                data-testid={PLAYBOOKS_TEST_IDS.newPlaybook}
                className="btn-primary py-1.5"
              >
                + New playbook
              </Link>
            </div>
          )}
        </header>
        <AgentBanner />
      </div>

      {duplicateError !== null && (
        <p role="alert" className="text-meta text-bad">
          {duplicateError}
        </p>
      )}

      {load.kind === 'failed' && (
        <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
          <p role="alert" className="text-meta text-bad">
            {load.message}
          </p>
          <button type="button" className="btn-ghost" onClick={retry}>
            Retry
          </button>
        </div>
      )}

      {none && needle === '' && <PlaybooksEmpty />}
      {view && needle !== '' && found === 0 && (
        <p className="text-meta text-ink-muted">No playbooks match “{search.trim()}”.</p>
      )}
      {view && found > 0 && (
        <PlaybookTable
          looks={looks.kind === 'loaded' ? looks.looks : null}
          groups={[
            { kind: 'mine', label: 'Yours', rows: mine },
            { kind: 'shared', label: 'Shared with you', rows: shared },
            { kind: 'public', label: 'Public', rows: other },
          ]}
          duplicating={duplicating}
          onDuplicate={(row) => void duplicate(row)}
        />
      )}
      {view?.notice && <NoticeBanner notice={view.notice} />}
    </section>
  );
}
