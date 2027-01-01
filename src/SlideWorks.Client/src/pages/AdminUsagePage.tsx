import { useEffect, useState } from 'react';
import { ADMINS_ONLY } from '../admin/translations/useAdminTranslations';
import { ApiError } from '../api/client';
import type { AdminUsageView } from '../api/types';
import { AdminSubNav } from '../components/AdminSubNav';
import { readUsage, usageError } from '../usage/adminUsage';
import { ADMIN_USAGE_TEST_IDS as IDS } from '../usage/testIds';
import { UsageCard } from '../usage/UsageCard';

type State =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: AdminUsageView }
  | { kind: 'failed'; message: string; adminsOnly: boolean };

// /admin/usage: whether this server sends usage counts, and what is in them.
export function AdminUsagePage() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    readUsage().then(
      (view) => active && setState({ kind: 'loaded', view }),
      (error: unknown) =>
        active &&
        setState({
          kind: 'failed',
          message: usageError(error),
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
            {state.adminsOnly ? 'Admins only' : 'Usage counts'}
          </h2>
          <p role="alert" data-testid={IDS.failed} className="panel px-4 py-3 text-meta text-bad">
            {state.message}
          </p>
        </div>
      )}
      {state.kind === 'loaded' && (
        <UsageCard view={state.view} onSaved={(view) => setState({ kind: 'loaded', view })} />
      )}
    </section>
  );
}
