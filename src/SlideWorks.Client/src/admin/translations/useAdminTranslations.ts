import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { AdminTranslationsPartProps, AdminTranslationsView } from './types';

// Every admin translations route sits under this path (K9).
export const ADMIN_TRANSLATIONS_API = '/api/admin/translations';

export const ADMINS_ONLY = 'Admins only';
export const UNREACHABLE = "Can't reach SlideWorks";

export type AdminTranslationsState =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: AdminTranslationsView }
  | { kind: 'failed'; message: string; adminsOnly: boolean };

// The page's one read of GET /api/admin/translations (K10), and `apply` for every write: each write answers with the
// whole refreshed view, which replaces this one. Only AdminTranslationsPage calls this; the parts get `apply` as a prop.
export function useAdminTranslations() {
  const [state, setState] = useState<AdminTranslationsState>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    api.get<AdminTranslationsView>(ADMIN_TRANSLATIONS_API).then(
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

  // A refusal resolves the server's own wording (ApiError.message, from its { error } body); a call that never got an
  // answer resolves UNREACHABLE. The view is replaced only on a 200.
  const apply: AdminTranslationsPartProps['apply'] = useCallback(async (call) => {
    try {
      const view = await call;
      setState({ kind: 'loaded', view });
      return null;
    } catch (error) {
      return error instanceof ApiError ? error.message : UNREACHABLE;
    }
  }, []);

  return { state, apply };
}
