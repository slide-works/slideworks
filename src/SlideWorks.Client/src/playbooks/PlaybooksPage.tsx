import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { duplicatePlaybook, listPlaybooks, playbookFailure } from './api';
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

// /playbooks: the person's own playbooks and "Shared with you", with the agent banner, search and Duplicate.
export function PlaybooksPage() {
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [search, setSearch] = useState('');
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);

  const read = () =>
    listPlaybooks().then(
      (view) => setLoad({ kind: 'loaded', view }),
      (error: unknown) => setLoad({ kind: 'failed', message: playbookFailure(error).message }),
    );

  useEffect(() => {
    let active = true;
    listPlaybooks().then(
      (view) => active && setLoad({ kind: 'loaded', view }),
      (error: unknown) =>
        active && setLoad({ kind: 'failed', message: playbookFailure(error).message }),
    );
    return () => {
      active = false;
    };
  }, []);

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
  const shared = view ? view.shared.filter((row) => matches(row, needle)) : [];
  const total = view ? view.mine.length + view.shared.length : 0;

  return (
    <section data-testid={PLAYBOOKS_TEST_IDS.page} className="grid gap-5">
      <AgentBanner />
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold tracking-tight text-ink">Playbooks</h1>
        {view && total > 0 && (
          <span className="rounded-full bg-panel-2 px-2 py-0.5 font-mono text-xs text-ink-muted">
            {total}
          </span>
        )}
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
            <Link to="/playbooks/new" className="btn-primary py-1.5">
              + New playbook
            </Link>
          </div>
        )}
      </header>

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
          <button type="button" className="btn-ghost" onClick={() => void read()}>
            Retry
          </button>
        </div>
      )}

      {view && view.mine.length === 0 && needle === '' && <PlaybooksEmpty />}
      {view && needle !== '' && mine.length + shared.length === 0 && (
        <p className="text-meta text-ink-muted">No playbooks match “{search.trim()}”.</p>
      )}
      {view && mine.length + shared.length > 0 && (
        <PlaybookTable
          groups={[
            { kind: 'mine', label: 'Yours', rows: mine },
            { kind: 'shared', label: 'Shared with you', rows: shared },
          ]}
          duplicating={duplicating}
          onDuplicate={(row) => void duplicate(row)}
        />
      )}
    </section>
  );
}
