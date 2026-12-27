import { useState, type ReactElement } from 'react';
import { api } from '../../api/client';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsPartProps, AdminTranslationsView } from './types';
import { ADMIN_TRANSLATIONS_API } from './useAdminTranslations';

// Caption debug: a switch that saves at once. While it is on, every translated live caption also carries the text it was
// translated from, and the big screen and the guests' subtitle strip show the two side by side. Server-wide.
export const CaptionDebugSwitch: (props: AdminTranslationsPartProps) => ReactElement = ({
  view,
  apply,
  toast,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      const message = await apply(
        api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/debug`, { on }),
      );
      if (message === null) {
        toast(on ? 'Caption debug on. Applies to the next sentence.' : 'Caption debug off.');
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-testid={IDS.captionDebug} className="panel grid gap-1 px-4 py-3 text-meta">
      <label className="flex items-center gap-2 font-semibold text-ink pointer-coarse:min-h-11">
        <input
          type="checkbox"
          role="switch"
          data-testid={IDS.captionDebugToggle}
          checked={view.captionDebug}
          disabled={busy}
          onChange={(event) => void change(event.target.checked)}
          className="disabled:opacity-60"
        />
        Caption debug
      </label>
      <p className="text-ink-muted">
        Shows the original beside each translated caption, on the big screen and on guests&apos;
        phones. For testing translations; turn it off before a real talk.
      </p>
      {error !== null && (
        <p role="alert" data-testid={IDS.captionDebugError} className="text-bad">
          {error}
        </p>
      )}
    </section>
  );
};
