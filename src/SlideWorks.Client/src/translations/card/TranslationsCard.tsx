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
  const switchRef = useRef<HTMLButtonElement>(null);
  // The control that started the running save; focus returns to it (or the add select) once the save has finished.
  const focusAfterSave = useRef<HTMLElement | null>(null);
  const focusSwitchAfterRetry = useRef(false);
  // One counter numbers every request, read or save. Only an answer newer than the last applied one is applied.
  const requests = useRef(0);
  const applied = useRef(0);
  const lastSave = useRef(0);
  const mounted = useRef(true);
  // Numbers the deck the card shows. A save only touches state while this is still the number it started under.
  const deckGeneration = useRef(0);
  // A new deck starts with no save running and no error, whatever the old deck's save is doing.
  const [seenDeck, setSeenDeck] = useState(deckId);
  if (seenDeck !== deckId) {
    setSeenDeck(deckId);
    setSaving(false);
    setError(null);
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    deckGeneration.current += 1;
    focusAfterSave.current = null;
  }, [deckId]);

  // Reads on mount, when the deck page's revision changes and on Retry. An answer older than one already applied is dropped.
  useEffect(() => {
    let current = true;
    const number = ++requests.current;
    readTranslations(deckId).then(
      (next) => {
        if (!current || number < applied.current) return;
        applied.current = number;
        setView(next);
        setError(null);
      },
      () => {
        focusSwitchAfterRetry.current = false;
        if (!current || number < applied.current) return;
        applied.current = number;
        setError(LOAD_FAILED);
      },
    );
    return () => {
      current = false;
    };
  }, [deckId, revision, attempt]);

  // After a save the control that started it gets focus back if it is still there and enabled, else the add select.
  useEffect(() => {
    const origin = focusAfterSave.current;
    if (saving || origin === null) return;
    focusAfterSave.current = null;
    const usable = origin.isConnected && !(origin as HTMLButtonElement).disabled;
    (usable ? origin : addRef.current)?.focus();
  }, [saving]);

  // After Retry brings the view back, focus goes to the switch.
  useEffect(() => {
    if (view !== null && focusSwitchAfterRetry.current) {
      focusSwitchAfterRetry.current = false;
      switchRef.current?.focus();
    }
  }, [view]);

  async function change(body: TranslationsChange, origin: HTMLElement, removal = false) {
    const number = ++requests.current;
    const forDeck = deckId;
    const generation = deckGeneration.current;
    lastSave.current = number;
    focusAfterSave.current = origin;
    setSaving(true);
    setError(null);
    let result: TranslationsView | string;
    try {
      result = await saveTranslations(forDeck, body);
    } catch (caught) {
      result = caught instanceof ApiError && caught.status === 400 ? caught.message : SAVE_FAILED;
    }
    // A save that outlived its deck (or the card) changes nothing: no state, no focus.
    if (!mounted.current || deckGeneration.current !== generation) return;
    // A removed row's button is gone once the save lands, so a successful removal sends focus to the add select.
    if (removal && typeof result !== 'string') focusAfterSave.current = addRef.current;
    if (lastSave.current === number) setSaving(false);
    if (number < applied.current) return;
    applied.current = number;
    if (typeof result === 'string') setError(result);
    else setView(result);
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
            ref={switchRef}
            data-testid={IDS.switch}
            aria-label="Translations"
            aria-checked={view.enabled}
            disabled={saving}
            onClick={(event) => void change({ enabled: !view.enabled }, event.currentTarget)}
            className="tap ml-auto shrink-0 rounded-full disabled:opacity-50"
          >
            <span
              aria-hidden
              className={`relative block h-5 w-9 rounded-full transition-colors ${view.enabled ? 'bg-accent' : 'bg-edge-strong'}`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${view.enabled ? 'translate-x-4' : ''}`}
              />
            </span>
          </button>
        )}
      </div>
      {view === null && error !== null && (
        <button
          type="button"
          data-testid={IDS.retry}
          onClick={() => {
            setError(null);
            focusSwitchAfterRetry.current = true;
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
              onChange={(event) =>
                void change({ primary: event.target.value }, event.currentTarget)
              }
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
                onRemove={(origin) =>
                  void change(
                    {
                      languages: view.languages
                        .filter((other) => other.code !== language.code)
                        .map((other) => other.code),
                    },
                    origin,
                    true,
                  )
                }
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
                void change(
                  {
                    languages: [
                      ...view.languages.map((language) => language.code),
                      event.target.value,
                    ],
                  },
                  event.currentTarget,
                )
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
