import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { AdminUsersView } from '../api/types';
import { AdminSubNav } from '../components/AdminSubNav';
import { AdminUserRow } from './admin/AdminUserRow';
import type { AdminAction } from './admin/AdminUserActions';
import { AdminUsersPager, rangeOf } from './admin/AdminUsersPager';
import { queryOf, useUrlSearch } from './admin/useUrlSearch';
import { LedgerHead } from './decks/LedgerHead';

// A page of the list, with the search and query string it answers.
type Shown = { view: AdminUsersView; q: string; query: string };
type Failure = { message: string; adminsOnly: boolean };

const COLUMNS = [{ label: 'Person' }, { label: 'Access' }, { label: 'Changed' }, { label: '' }];
const ADMINS_ONLY = 'Admins only';
const UNREACHABLE = "Can't reach SlideWorks";

// What a screen reader is told when the list changes.
function countLine({ view, q }: Shown): string {
  const { total, pageSize, page, users } = view;
  if (total === 0) return `No people match “${q}”`;
  if (total === 1) return '1 person';
  if (total <= pageSize) return `${total} people`;
  return `Showing ${rangeOf({ page, pageSize, shown: users.length, total })} people`;
}

// /admin/users: everyone who has asked for access, 50 at a time, from GET /api/admin/users?q=&page=
// (AdminUsersView). Every action is a POST that answers with the same page, refreshed; the server's order is kept.
export function AdminUsersPage() {
  const { q, page, typed, type, clear, turnTo, correct } = useUrlSearch();
  const query = queryOf(q, page);
  // The last page that arrived stays on screen while another loads.
  const [shown, setShown] = useState<Shown | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [reload, setReload] = useState(0);
  // Counts the reads started, so an action's answer that a newer read has overtaken is not drawn.
  const reads = useRef(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; at: number; n: number } | null>(
    null,
  );
  const searchBox = useRef<HTMLInputElement>(null);
  const tbody = useRef<HTMLTableSectionElement>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    reads.current += 1;
    api.get<AdminUsersView>(`/api/admin/users${query}`).then(
      (view) => {
        if (!active) return;
        setFailure(null);
        setShown({ view, q, query });
      },
      (error: unknown) =>
        active &&
        setFailure({
          message: error instanceof ApiError ? error.message : UNREACHABLE,
          adminsOnly:
            error instanceof ApiError && error.status === 403 && error.message === ADMINS_ONLY,
        }),
    );
    return () => {
      active = false;
    };
  }, [q, query, reload]);

  // A page past the end comes back as the last one: the URL follows.
  useEffect(() => {
    if (shown?.query === query) correct(shown.view.page);
  }, [shown, query, correct]);

  // After an action or a row error, focus goes to that person's row: its first enabled button, or the row itself.
  // If they have moved to another page, it goes to the row now in their place, never to its buttons. It stays put
  // when the admin has already moved to something else.
  useEffect(() => {
    if (!focusRequest) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !tbody.current?.contains(focused)) return;
    const rows = [...(tbody.current?.querySelectorAll<HTMLElement>('[data-user-id]') ?? [])];
    const row = rows.find((candidate) => candidate.dataset.userId === focusRequest.id);
    const target = row
      ? (row.querySelector<HTMLElement>('button:not(:disabled)') ?? row)
      : (rows[Math.min(focusRequest.at, rows.length - 1)] ?? searchBox.current);
    target?.focus();
  }, [focusRequest]);

  async function act(id: string, action: AdminAction, at: number) {
    setBusyId(id);
    setRowError(null);
    const sentAt = reads.current;
    try {
      const view = await api.post<AdminUsersView>(`/api/admin/users/${id}/${action}${query}`);
      // The admin searched or turned the page while this was out: read where they are now instead.
      if (reads.current === sentAt) setShown({ view, q, query });
      else setReload((n) => n + 1);
    } catch (error) {
      setRowError({ id, message: error instanceof ApiError ? error.message : UNREACHABLE });
    } finally {
      setBusyId(null);
      setFocusRequest((previous) => ({ id, at, n: (previous?.n ?? 0) + 1 }));
    }
  }

  if (failure && (failure.adminsOnly || !shown)) {
    return (
      <section data-testid="admin-users-page" className="grid gap-3">
        <AdminSubNav />
        <h2 className="text-lg font-bold tracking-tight text-ink">
          {failure.adminsOnly ? 'Admins only' : 'People'}
        </h2>
        <p
          role="alert"
          data-testid="admin-users-error"
          className="panel px-4 py-3 text-meta text-bad"
        >
          {failure.message}
        </p>
      </section>
    );
  }

  const view = shown?.view ?? null;
  // Rows that answer an earlier search or page can be read, not acted on.
  const stale = shown?.query !== query;
  return (
    <section data-testid="admin-users-page" className="grid grid-cols-1 gap-5">
      <AdminSubNav />
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-bold tracking-tight text-ink">People</h2>
        {view && (
          <span
            data-testid="admin-pending-count"
            className={`pill font-mono ${view.pendingCount === 0 ? 'pill-neutral' : 'pill-warn'}`}
          >
            {view.pendingCount} waiting
          </span>
        )}
        <input
          ref={searchBox}
          type="search"
          aria-label="Search people by name or email"
          placeholder="Search name or email"
          data-testid="admin-users-search"
          className="field w-full py-1.5 sm:ml-auto sm:w-64"
          value={typed}
          onChange={(event) => type(event.target.value)}
        />
      </div>
      <p role="status" data-testid="admin-users-status" className="sr-only">
        {shown && countLine(shown)}
      </p>
      {failure && (
        <div className="panel flex flex-wrap items-center gap-3 px-4 py-3">
          <p role="alert" data-testid="admin-users-error" className="text-meta text-bad">
            {failure.message}
          </p>
          <button
            type="button"
            data-testid="admin-users-retry"
            className="btn-ghost"
            onClick={() => setReload((n) => n + 1)}
          >
            Retry
          </button>
        </div>
      )}
      {shown && shown.view.total === 0 && (
        <div data-testid="admin-users-empty" className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 text-meta [overflow-wrap:anywhere] text-ink-muted">
            No people match “{shown.q}”.
          </p>
          <button
            type="button"
            data-testid="admin-users-clear"
            className="btn-ghost"
            onClick={() => {
              clear();
              searchBox.current?.focus();
            }}
          >
            Clear search
          </button>
        </div>
      )}
      {view && view.total > 0 && (
        <div className="panel overflow-x-auto" aria-busy={stale && !failure}>
          <table data-testid="admin-users-table" className="cards w-full border-collapse text-meta">
            <LedgerHead columns={COLUMNS} />
            <tbody ref={tbody}>
              {view.users.map((user, at) => (
                <AdminUserRow
                  key={user.id}
                  user={user}
                  disabled={busyId !== null || stale}
                  error={rowError?.id === user.id ? rowError.message : null}
                  onAction={(action) => void act(user.id, action, at)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {view && view.total > view.pageSize && (
        <AdminUsersPager
          page={view.page}
          pageSize={view.pageSize}
          shown={view.users.length}
          total={view.total}
          onPage={(next) => {
            turnTo(next);
            window.scrollTo(0, 0);
          }}
        />
      )}
    </section>
  );
}
