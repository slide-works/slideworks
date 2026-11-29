import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { languageOf, supportedLanguages } from '../languages';
import { CoverageRow } from './CoverageRow';
import { PreviewMenu } from './PreviewMenu';
import { TRANSLATIONS_CARD_TEST_IDS as IDS } from './testIds';
import { readTranslations, saveTranslations } from './translationsApi';
import type { TranslationsChange, TranslationsView } from './translationsView';

const LOAD_FAILED = "Couldn't load translations. Try again.";
const SAVE_FAILED = "Couldn't save. Try again.";

// The deck page's Translations card (SW-886 K7), for a person who can edit the deck. It reads
// GET /api/decks/{deckId}/translations on mount and again whenever `revision` changes, keeping the last view while it
// reads. Every change is one PUT with only what changed, and the card shows the view the server returns. A 400 shows the
// server's message; any other failure shows "Couldn't save. Try again." and the last good view stays.
export function TranslationsCard({ deckId, revision }: { deckId: string; revision: number }) {
  const [view, setView] = useState<TranslationsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const addRef = useRef<HTMLSelectElement>(null);
  const focusAddAfterSave = useRef(false);
  const writes = useRef(0);

  // Reads on mount, when the deck page's revision changes and on Retry. A read that a save overtook is dropped.
  useEffect(() => {
    let current = true;
    const startedAt = writes.current;
    readTranslations(deckId).then(
      (next) => {
        if (!current || writes.current !== startedAt) return;
        setView(next);
        setError(null);
      },
      () => {
        if (current && writes.current === startedAt) setError(LOAD_FAILED);
      },
    );
    return () => {
      current = false;
    };
  }, [deckId, revision, attempt]);

  // After a removal the focused button is gone: focus goes to the add select once the save has finished.
  useEffect(() => {
    if (!saving && focusAddAfterSave.current) {
      focusAddAfterSave.current = false;
      addRef.current?.focus();
    }
  }, [saving]);

  async function change(body: TranslationsChange) {
    writes.current++;
    setSaving(true);
    setError(null);
    try {
      setView(await saveTranslations(deckId, body));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 400 ? caught.message : SAVE_FAILED);
      focusAddAfterSave.current = false;
    } finally {
      setSaving(false);
    }
  }

  const primaryName = view === null ? '' : (languageOf(view.primary)?.englishName ?? view.primary);
  const inList = new Set(view?.languages.map((language) => language.code));
  const primaryOptions = supportedLanguages.filter((language) => !inList.has(language.code));
  const addOptions = primaryOptions.filter((language) => language.code !== view?.primary);

  return (
    <section
      data-testid={IDS.card}
      aria-label="Translations"
      className="panel grid gap-3 p-4 text-meta"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-ink">Translations</h2>
        {view !== null && (
          <button
            type="button"
            role="switch"
            data-testid={IDS.switch}
            aria-label="Translations"
            aria-checked={view.enabled}
            disabled={saving}
            onClick={() => void change({ enabled: !view.enabled })}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${view.enabled ? 'bg-accent' : 'bg-edge-strong'}`}
          >
            <span
              aria-hidden
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${view.enabled ? 'translate-x-4' : ''}`}
            />
          </button>
        )}
      </div>
      {view === null && error !== null && (
        <button
          type="button"
          data-testid={IDS.retry}
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
          className="btn-ghost justify-self-start"
        >
          Retry
        </button>
      )}
      {view !== null && !view.enabled && (
        <div data-testid={IDS.offNote} className="grid gap-1 text-ink-muted">
          <p>{`Off. Guests see the slides in ${primaryName} only.`}</p>
          <p>
            Turn it on here, or ask your agent to add translations. It will call{' '}
            <code>set_translations</code>.
          </p>
        </div>
      )}
      {view !== null && view.enabled && (
        <>
          <label className="grid gap-1">
            <span className="font-semibold text-ink-muted">Primary language</span>
            <select
              data-testid={IDS.primary}
              value={view.primary}
              disabled={saving}
              onChange={(event) => void change({ primary: event.target.value })}
              className="field"
            >
              {primaryOptions.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.englishName}
                </option>
              ))}
            </select>
          </label>
          <p className="text-ink-muted">
            Primary is what the big screen, the presenter and the notes use, and what every other
            language falls back to.
          </p>
          <ul className="grid gap-2">
            {view.languages.map((language) => (
              <CoverageRow
                key={language.code}
                language={language}
                disabled={saving}
                onRemove={() => {
                  focusAddAfterSave.current = true;
                  void change({
                    languages: view.languages
                      .filter((other) => other.code !== language.code)
                      .map((other) => other.code),
                  });
                }}
              />
            ))}
          </ul>
          <label className="grid gap-1">
            <span className="font-semibold text-ink-muted">Add a language</span>
            <select
              ref={addRef}
              data-testid={IDS.add}
              value=""
              disabled={saving}
              onChange={(event) =>
                void change({
                  languages: [
                    ...view.languages.map((language) => language.code),
                    event.target.value,
                  ],
                })
              }
              className="field"
            >
              <option value="">Add a language…</option>
              {addOptions.map((language) => (
                <option key={language.code} value={language.code}>
                  {`${language.name} · ${language.englishName}`}
                </option>
              ))}
            </select>
          </label>
          <p className="text-ink-muted">Removing a language keeps its translations.</p>
          {view.languages.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <PreviewMenu languages={view.languages} />
              <span className="text-ink-muted">
                {`This opens the player in that language. A missing or out-of-date line shows in ${primaryName}.`}
              </span>
            </div>
          )}
        </>
      )}
      {error !== null && (
        <p role="alert" data-testid={IDS.error} className="text-bad">
          {error}
        </p>
      )}
    </section>
  );
}
