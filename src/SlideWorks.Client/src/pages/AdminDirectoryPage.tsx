import { useEffect, useState } from 'react';
import { DirectoryCard } from '../admin/directory/DirectoryCard';
import { ADMIN_DIRECTORY_TEST_IDS as IDS } from '../admin/directory/testIds';
import { ADMINS_ONLY, UNREACHABLE } from '../admin/translations/useAdminTranslations';
import { ApiError, api } from '../api/client';
import type { AdminDirectoryView } from '../api/types';
import { AdminSubNav } from '../components/AdminSubNav';

type State =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: AdminDirectoryView }
  | { kind: 'failed'; message: string; adminsOnly: boolean };

// /admin/directory: when the last team sync ran, how it went and what changed, from one GET /api/admin/directory.
export function AdminDirectoryPage() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    api.get<AdminDirectoryView>('/api/admin/directory').then(
      (view) => active && setState({ kind: 'loaded', view }),
      (error: unknown) =>
        active &&
        setState({
          kind: 'failed',
          message: error instanceof ApiError ? error.message : UNREACHABLE,
          adminsOnly:
            error instanceof ApiError && error.status === 403 && error.message === ADMINS_ONLY,
        }),
    );
    return () => {
      active = false;
    };
  }, []);

  return (
    <section data-testid={IDS.page} className="grid grid-cols-1 gap-5">
      <AdminSubNav />
      {state.kind === 'loading' && (
        <p data-testid={IDS.loading} className="text-meta text-ink-muted">
          Loading…
        </p>
      )}
      {state.kind === 'failed' && (
        <div className="grid gap-3">
          <h2 className="text-lg font-bold tracking-tight text-ink">
            {state.adminsOnly ? 'Admins only' : 'Team directory'}
          </h2>
          <p role="alert" data-testid={IDS.failed} className="panel px-4 py-3 text-meta text-bad">
            {state.message}
          </p>
        </div>
      )}
      {state.kind === 'loaded' && <DirectoryCard view={state.view} />}
    </section>
  );
}
