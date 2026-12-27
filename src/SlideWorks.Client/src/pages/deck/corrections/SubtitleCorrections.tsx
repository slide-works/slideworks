import { useEffect, useRef, useState } from 'react';
import { SUBTITLE_CORRECTIONS_TEST_IDS as IDS } from './subtitleCorrectionsTestIds';
import { useSubtitleCorrections } from './useSubtitleCorrections';

// The deck page's "Subtitle corrections" card, for the deck's owner: the heard => meant pairs subtitles use before they
// are translated (SW-1149 C3). Save sends the whole list. Focus goes to a new row's heard input after Add or a tap on a
// suggestion, and to the message after a failed save.
export function SubtitleCorrections({ deckId }: { deckId: string }) {
  const { state, rows, saved, saving, message, add, change, remove, save } =
    useSubtitleCorrections(deckId);
  const [focusKey, setFocusKey] = useState<number | null>(null);
  const [focusMessage, setFocusMessage] = useState(0);
  const heardInputs = useRef(new Map<number, HTMLInputElement>());
  const messageRef = useRef<HTMLParagraphElement>(null);

  // Only Add and a chip set focusKey, so removing another row never moves focus.
  useEffect(() => {
    if (focusKey !== null) heardInputs.current.get(focusKey)?.focus();
  }, [focusKey]);

  useEffect(() => {
    if (focusMessage > 0) messageRef.current?.focus();
  }, [focusMessage]);

  const addRow = (meant?: string) => setFocusKey(add(meant));
  const submit = async () => {
    if (!(await save())) setFocusMessage((n) => n + 1);
  };

  return (
    <section
      data-testid={IDS.card}
      aria-label="Subtitle corrections"
      className="panel grid gap-3 p-4 text-meta"
    >
      <h2 data-testid={IDS.title} className="text-base font-semibold text-ink">
        Subtitle corrections
      </h2>
      <p className="text-ink-muted">
        When the phone mishears a name, add what it heard and what was meant. Subtitles use these
        before they are translated.
      </p>
      {state.kind === 'loading' && <p className="text-ink-muted">Loading the corrections.</p>}
      {state.kind === 'failed' && (
        <p role="alert" data-testid={IDS.message} className="text-bad">
          The corrections could not be loaded.
        </p>
      )}
      {state.kind === 'ready' && (
        <>
          <ul data-testid={IDS.rows} className="grid gap-2">
            {rows.map((row, index) => {
              const n = index + 1;
              const text = `${row.heard} => ${row.meant}`;
              return (
                <li key={row.key} data-testid={IDS.row(n)} className="flex flex-wrap gap-2">
                  <label className="grid min-w-0 flex-1 gap-1">
                    <span className="text-xs text-ink-muted">Heard</span>
                    <input
                      data-testid={IDS.heard(n)}
                      ref={(element) => {
                        if (element) heardInputs.current.set(row.key, element);
                        else heardInputs.current.delete(row.key);
                      }}
                      aria-label={`Heard, correction ${n}`}
                      value={row.heard}
                      onChange={(event) => change(row.key, 'heard', event.target.value)}
                      className="field w-full min-w-0"
                    />
                  </label>
                  <label className="grid min-w-0 flex-1 gap-1">
                    <span className="text-xs text-ink-muted">Meant</span>
                    <input
                      data-testid={IDS.meant(n)}
                      aria-label={`Meant, correction ${n}`}
                      value={row.meant}
                      onChange={(event) => change(row.key, 'meant', event.target.value)}
                      className="field w-full min-w-0"
                    />
                  </label>
                  <button
                    type="button"
                    data-testid={IDS.remove(n)}
                    aria-label={`Remove correction ${text}`}
                    onClick={() => remove(row.key)}
                    className="tap self-end py-2 text-accent"
                  >
                    Remove
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid={IDS.add}
              disabled={rows.length >= state.max}
              onClick={() => addRow()}
              className="tap text-accent disabled:text-ink-faint"
            >
              Add correction
            </button>
          </div>
          {state.suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {state.suggestions.map((term) => (
                <button
                  key={term}
                  type="button"
                  data-testid={IDS.suggestion}
                  disabled={rows.length >= state.max}
                  onClick={() => addRow(term)}
                  className="rounded-full border border-edge px-2 py-0.5 text-ink disabled:text-ink-faint"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid={IDS.save}
              disabled={saving}
              onClick={() => void submit()}
              className="btn-primary"
            >
              Save
            </button>
            {saved && (
              <span role="status" data-testid={IDS.saved} className="text-ink-muted">
                Saved
              </span>
            )}
          </div>
          {message !== null && (
            <p
              ref={messageRef}
              tabIndex={-1}
              role="alert"
              data-testid={IDS.message}
              className="text-bad"
            >
              {message}
            </p>
          )}
        </>
      )}
    </section>
  );
}
