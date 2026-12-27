import { useEffect, useRef, useState, type ReactElement } from 'react';
import { api } from '../../api/client';
import { modelOptionLabel } from './modelLabels';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminTranslationsPartProps, AdminTranslationsView } from './types';
import { ADMIN_TRANSLATIONS_API } from './useAdminTranslations';

// "A", "A and B", "A, B and C".
function join(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// A code outside the catalogue breaks K9, so it throws rather than showing a raw code.
function englishName(languages: AdminTranslationsView['languages'], code: string): string {
  const language = languages.find((candidate) => candidate.code === code);
  if (language === undefined) throw new Error(`Unknown language code ${code}`);
  return language.englishName;
}

// The default model (SW-943 C1): the select saves at once, and the warnings come from the view's defaultMissing and the
// default card's health; the client never works out coverage itself.
export const DefaultPicker: (props: AdminTranslationsPartProps) => ReactElement = ({
  view,
  apply,
  toast,
}) => {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const select = useRef<HTMLSelectElement>(null);
  const refocus = useRef(false);

  // A disabled select can't take focus, so focus returns once the save has finished.
  useEffect(() => {
    if (busy || !refocus.current) return;
    refocus.current = false;
    select.current?.focus();
  }, [busy]);

  async function change(modelId: string) {
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      const message = await apply(
        api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/default`, { modelId }),
      );
      if (message === null) {
        setSaved(true);
        toast('Default saved. Applies to the next sentence.');
      } else {
        setError(message);
      }
      refocus.current = true;
    } finally {
      setBusy(false);
    }
  }

  const current = view.models.find((model) => model.id === view.defaultModelId);
  const lines: string[] = [];
  if (current !== undefined) {
    if (view.defaultMissing.length === 0) {
      lines.push(`${current.displayName} covers every language in the catalogue.`);
    } else {
      const langs = join(view.defaultMissing.map((code) => englishName(view.languages, code)));
      lines.push(
        `${current.displayName} has no ${langs}. ${langs} pairs without a row below won't be translated.`,
      );
    }
  }

  return (
    <section
      data-testid={IDS.defaultPicker}
      className="panel grid grid-cols-1 gap-2 px-4 py-3 text-meta"
    >
      <h2 className="text-base font-semibold text-ink">Default model</h2>
      <div className="flex flex-wrap items-center gap-2">
        <select
          ref={select}
          data-testid={IDS.defaultSelect}
          aria-label="Default model"
          value={view.defaultModelId ?? ''}
          disabled={busy}
          className="field min-w-0 py-1.5 disabled:opacity-60"
          onChange={(event) => void change(event.target.value)}
        >
          {current === undefined && <option value="">No default</option>}
          {view.models.map((model) => (
            <option key={model.id} value={model.id}>
              {modelOptionLabel(model)}
            </option>
          ))}
        </select>
        {saved && (
          <span data-testid={IDS.defaultSaved} className="text-ok">
            Saved
          </span>
        )}
      </div>
      {error !== null && (
        <p role="alert" data-testid={IDS.defaultError} className="text-bad">
          {error}
        </p>
      )}
      {lines.map((line) => (
        <p key={line} data-testid={IDS.defaultWarning} className="text-ink-muted">
          {line}
        </p>
      ))}
    </section>
  );
};
