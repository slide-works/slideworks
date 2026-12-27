import { useState, type ReactElement } from 'react';
import { api } from '../../../api/client';
import type { AdminTranslationsPartProps, AdminTranslationsView } from '../types';
import { ADMIN_TRANSLATIONS_API } from '../useAdminTranslations';
import { TRANSLATION_LOG_TEST_IDS as IDS } from './testIds';

type TranslationLogSwitchProps = AdminTranslationsPartProps & {
  // Called once the server has saved the change, so the list is read again.
  onChanged(): void;
};

// The translation log switch (D1): saves at once with PUT /api/admin/translations/log, like the caption debug switch.
export const TranslationLogSwitch: (props: TranslationLogSwitchProps) => ReactElement = ({
  view,
  apply,
  toast,
  onChanged,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      const message = await apply(
        api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/log`, { on }),
      );
      if (message === null) {
        toast(on ? 'Translation log on. Applies to the next sentence.' : 'Translation log off.');
        onChanged();
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-testid={IDS.switch} className="panel grid gap-1 px-4 py-3 text-meta">
      <label className="flex items-center gap-2 font-semibold text-ink pointer-coarse:min-h-11">
        <input
          type="checkbox"
          role="switch"
          data-testid={IDS.switchToggle}
          checked={view.translationLog}
          disabled={busy}
          onChange={(event) => void change(event.target.checked)}
          className="disabled:opacity-60"
        />
        Keep a translation log
      </label>
      <p className="text-ink-muted">
        Stores what speakers say and every translation of it, for every talk on this server, until
        you clear it. Speakers see that their talk is logged.
      </p>
      {error !== null && (
        <p role="alert" data-testid={IDS.switchError} className="text-bad">
          {error}
        </p>
      )}
    </section>
  );
};
