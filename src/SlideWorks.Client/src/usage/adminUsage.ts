import { UNREACHABLE } from '../admin/translations/useAdminTranslations';
import { ApiError, api } from '../api/client';
import type { AdminUsageView } from '../api/types';

const API = '/api/admin/usage';
const ANSWERED = 'sw-usage-answered';

export const readUsage = () => api.get<AdminUsageView>(API);

// Either answer ends the notice, for every admin: here at once, elsewhere on the next load.
async function answered(answer: Promise<AdminUsageView>): Promise<AdminUsageView> {
  const view = await answer;
  window.dispatchEvent(new Event(ANSWERED));
  return view;
}

export const saveUsage = (on: boolean) => answered(api.put<AdminUsageView>(API, { on }));

// OK on the notice. It leaves the switch alone, which another admin may have turned off since this page loaded.
export const acknowledgeUsage = () => answered(api.post<AdminUsageView>(`${API}/notice`));

export function onUsageAnswered(then: () => void): () => void {
  window.addEventListener(ANSWERED, then);
  return () => window.removeEventListener(ANSWERED, then);
}

export const usageError = (error: unknown) =>
  error instanceof ApiError ? error.message : UNREACHABLE;
