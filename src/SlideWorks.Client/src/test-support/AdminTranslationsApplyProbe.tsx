import { useState } from 'react';
import { api } from '../api/client';
import type { AdminTranslationsView } from '../admin/translations/types';
import {
  ADMIN_TRANSLATIONS_API,
  useAdminTranslations,
} from '../admin/translations/useAdminTranslations';

// Component tests only: useAdminTranslations with one button that applies PUT default { modelId }, the value apply
// resolved ("null" for null) and the view's default model, so a spec can see what apply did to the view.
export function AdminTranslationsApplyProbe({ modelId }: { modelId: string }) {
  const { state, apply } = useAdminTranslations();
  const [resolved, setResolved] = useState('none');
  const put = () =>
    void apply(
      api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/default`, { modelId }),
    ).then((result) => setResolved(result ?? 'null'));
  return (
    <>
      <button type="button" onClick={put}>
        Apply
      </button>
      <output data-testid="probe-resolved">{resolved}</output>
      <output data-testid="probe-default">
        {state.kind === 'loaded' ? (state.view.defaultModelId ?? 'no default') : state.kind}
      </output>
    </>
  );
}
