import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { duplicatePage, listPages, pageFailure } from './api';
import { PageTable } from './list/PageTable';
import { ScopeChips } from './list/ScopeChips';
import { appendRows, PAGE_GROUPS } from './list/rows';
import { PagesEmpty } from './list/PagesEmpty';
import { PAGES_LIST_TEST_IDS } from './list/testIds';
import { PAGES_TEST_IDS } from './testIds';
import type { PageRowView, PageScope } from './types';

const DEBOUNCE_MS = 300;

const NONE_IN: Record<PageScope, string> = {
  all: 'No pages yet.',
  yours: 'You have no pages yet.',
  public: 'No public pages yet.',
};

// The server's default is `all`, so it is left off.
const scopeParam = (scope: PageScope) => (scope === 'all' ? undefined : scope);

type Load =
  | { kind: 'loading' }
  // `query` and `scope` are the search and filter the rows and the cursor belong to.
  | {
      kind: 'loaded';
      scope: PageScope;
      query: string;
      rows: PageRowView[];
      nextCursor: string | null;
    }
  | { kind: 'failed'; message: string };

// /playbooks/pages: the person's pages, those shared with them and every public page, grouped Yours / Shared with you /
// Public, with server search and Load more. Rows are grouped by `source`; the server's order is kept inside each group.
export function PagesPage() {
  const navigate = useNavigate();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<PageScope>('all');
  const [moreError, setMoreError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [duplicateError, setDuplicateError] = useState<string | null>(null);
  // Only the newest list request may write its answer.
  const latest = useRef(0);

  const read = useCallback((query: string, shown: PageScope) => {
    const mine = ++latest.current;
    return listPages({ q: query, scope: scopeParam(shown) }).then(
      (view) => {
        if (latest.current !== mine) return;
        setMoreError(null);
        setLoadingMore(false);
        setLoad({
          kind: 'loaded',
          scope: shown,
          query,
          rows: view.pages,
          nextCursor: view.nextCursor,
        });
      },
      (error: unknown) => {
        if (latest.current === mine) {
          setLoadingMore(false);
          setLoad({ kind: 'failed', message: pageFailure(error).message });
        }
      },
    );
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void read(q, scope);
  }, [q, scope, read]);

  const retry = () => {
    setLoad({ kind: 'loading' });
    void read(q, scope);
  };

  // Whether the rows shown answer the search and filter as they are now.
  const current = load.kind === 'loaded' && load.query === q && load.scope === scope;

  const loadMore = async () => {
    // A cursor is only good for the search and filter it came from.
    if (load.kind !== 'loaded' || load.nextCursor === null || !current) return;
    const mine = latest.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const view = await listPages({ q, scope: scopeParam(scope), cursor: load.nextCursor });
      if (latest.current === mine)
        setLoad({
          kind: 'loaded',
          scope: load.scope,
          query: load.query,
          rows: appendRows(load.rows, view.pages),
          nextCursor: view.nextCursor,
        });
    } catch (error) {
      if (latest.current === mine) setMoreError(pageFailure(error).message);
    } finally {
      if (latest.current === mine) setLoadingMore(false);
    }
  };

  const duplicate = async (row: PageRowView) => {
    setDuplicating(true);
    setDuplicateError(null);
    try {
      const copy = await duplicatePage(row.id);
      navigate(`/playbooks/pages/${encodeURIComponent(copy.id)}`);
    } catch (error) {
      setDuplicateError(pageFailure(error).message);
      setDuplicating(false);
    }
  };

  const rows = load.kind === 'loaded' ? load.rows : [];

  return (
    <section data-testid={PAGES_TEST_IDS.listPage} className="grid grid-cols-1 gap-5">
      <div className="grid gap-1.5">
        <header className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-bold tracking-tight text-ink">Pages</h1>
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <ScopeChips scope={scope} testId={PAGES_LIST_TEST_IDS.scope} onChange={setScope} />
            <input
              type="search"
              aria-label="Search pages"
              placeholder="Search pages"
              data-testid={PAGES_LIST_TEST_IDS.search}
              className="field w-full py-1.5 sm:w-56"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Link
              to="/playbooks/pages/new"
              data-testid={PAGES_LIST_TEST_IDS.newPage}
              className="btn-primary py-1.5"
            >
              + New page
            </Link>
          </div>
        </header>
        <p className="text-meta text-ink-muted">
          A page is a reusable prompt that can produce one or more slides. Add it to a{' '}
          <Link to="/playbooks" className="text-accent-dark underline">
            playbook
          </Link>
          , or ask your agent to try it.
        </p>
      </div>

      {duplicateError !== null && (
        <p
          role="alert"
          data-testid={PAGES_LIST_TEST_IDS.actionError}
          className="text-meta text-bad"
        >
          {duplicateError}
        </p>
      )}

      {load.kind === 'failed' && (
        <div
          data-testid={PAGES_LIST_TEST_IDS.failed}
          className="panel flex flex-wrap items-center gap-3 px-4 py-3"
        >
          <p role="alert" className="text-meta text-bad">
            Couldn&apos;t load pages. {load.message}
          </p>
          <button
            type="button"
            data-testid={PAGES_LIST_TEST_IDS.retry}
            className="btn-ghost"
            onClick={retry}
          >
            Retry
          </button>
        </div>
      )}

      {current && rows.length === 0 && q === '' && load.scope === 'all' && <PagesEmpty />}
      {current && rows.length === 0 && (q !== '' || load.scope !== 'all') && (
        <p data-testid={PAGES_LIST_TEST_IDS.noMatch} className="text-meta text-ink-muted">
          {q !== '' ? `No pages match “${q}”.` : NONE_IN[load.scope]}
        </p>
      )}
      {rows.length > 0 && (
        <PageTable
          groups={PAGE_GROUPS.map(({ source, label }) => ({
            kind: source,
            label,
            rows: rows.filter((row) => row.source === source),
          }))}
          duplicating={duplicating}
          onDuplicate={(row) => void duplicate(row)}
        />
      )}

      {moreError !== null && (
        <p
          role="alert"
          data-testid={PAGES_LIST_TEST_IDS.actionError}
          className="text-meta text-bad"
        >
          {moreError}
        </p>
      )}
      {current && load.nextCursor !== null && (
        <button
          type="button"
          data-testid={PAGES_LIST_TEST_IDS.loadMore}
          disabled={loadingMore}
          className="btn-ghost justify-self-center"
          onClick={() => void loadMore()}
        >
          Load more
        </button>
      )}
    </section>
  );
}
