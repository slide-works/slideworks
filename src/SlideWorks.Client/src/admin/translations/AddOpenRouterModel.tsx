import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api } from '../../api/client';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { pinFoot } from '../../playbooks/sharing/pinFoot';
import { refusalText } from './busyText';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type {
  AdminOpenRouterModelRequest,
  AdminTranslationsPartProps,
  AdminTranslationsView,
} from './types';
import { ADMIN_TRANSLATIONS_API } from './useAdminTranslations';

const KEY_HINT = 'Set Translation__OpenRouter__ApiKey on the server to add OpenRouter models.';
const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';

// A whole number, or null: the server words the refusal for anything else.
function wholeNumber(text: string): number | null {
  const value = text.trim() === '' ? Number.NaN : Number(text);
  return Number.isInteger(value) ? value : null;
}

// Focus the add button once the refreshed view has committed. The button can be a new element by then (the no-model
// panel is replaced by the cards), so it is found again rather than held in a ref. Aria-disabled keeps it focusable.
export function focusAddButton() {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>(`[data-testid="${IDS.openRouterAdd}"]`)?.focus(),
  );
}

// The "Add OpenRouter model" button and its form (SW-1261 C11). The button is disabled until the server has a key.
// Nothing is validated here beyond what the number inputs do: the server refuses and words it.
export function AddOpenRouterModel({
  view,
  apply,
  toast,
  align = 'end',
}: AdminTranslationsPartProps & { align?: 'start' | 'end' }) {
  const titleId = useId();
  const hintId = useId();
  const dialogHintId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [name, setName] = useState('');
  const [timeout, setTimeoutText] = useState('3000');
  const [parallel, setParallel] = useState('8');
  const [languages, setLanguages] = useState<string[]>([]);
  const [denyData, setDenyData] = useState(true);
  const [reasoningOff, setReasoningOff] = useState(true);
  const sent = useRef(false);
  const alert = useRef<HTMLParagraphElement>(null);

  // Controls are disabled while the call runs, and a disabled control can't take focus: focus moves once they are back.
  useEffect(() => {
    if (busy || error === null) return;
    alert.current?.focus();
    // Clear of the pinned buttons.
    alert.current?.scrollIntoView({ block: 'nearest' });
  }, [busy, error]);

  function close() {
    setOpen(false);
    focusAddButton();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setError(null);
    const body: AdminOpenRouterModelRequest = {
      remoteModel: model,
      displayName: name,
      // Catalogue order, whatever order they were ticked in.
      languages: view.languages.map((one) => one.code).filter((code) => languages.includes(code)),
      timeoutMs: wholeNumber(timeout),
      parallel: wholeNumber(parallel),
      denyDataCollection: denyData,
      reasoningOff,
    };
    const message = await apply(
      api.post<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/models`, body),
    );
    sent.current = false;
    setBusy(false);
    if (message !== null) {
      setError(refusalText(message));
      return;
    }
    toast(`Added ${name.trim()}.`);
    setModel('');
    setName('');
    setTimeoutText('3000');
    setParallel('8');
    setLanguages([]);
    setDenyData(true);
    setReasoningOff(true);
    close();
  }

  const toggle = (code: string) =>
    setLanguages((now) =>
      now.includes(code) ? now.filter((one) => one !== code) : [...now, code],
    );

  return (
    <>
      <div
        className={`grid gap-1 ${align === 'start' ? 'justify-items-start' : 'justify-items-end'}`}
      >
        <button
          type="button"
          data-testid={IDS.openRouterAdd}
          aria-disabled={!view.openRouterKeySet}
          aria-describedby={view.openRouterKeySet ? undefined : hintId}
          className="btn-primary"
          onClick={() => {
            // The key gates opening only: a dialog already open stays open if a refreshed view drops the key.
            if (view.openRouterKeySet) setOpen(true);
          }}
        >
          Add OpenRouter model
        </button>
        {!view.openRouterKeySet && (
          <p id={hintId} data-testid={IDS.openRouterAddHint} className="text-meta text-ink-muted">
            {KEY_HINT}
          </p>
        )}
      </div>
      {open && (
        <ModalDialog
          labelledBy={titleId}
          describedBy={dialogHintId}
          testId={IDS.openRouterDialog}
          widthClassName="max-w-lg"
          onClose={() => {
            if (!busy) close();
          }}
        >
          <form
            className="grid max-h-[calc(100dvh-3rem)] grid-cols-1 overflow-y-auto wrap-anywhere"
            onSubmit={save}
          >
            <header className="grid gap-0.5 border-b border-edge px-5 py-3">
              <h2 id={titleId} className="text-base font-bold text-ink">
                Add an OpenRouter model
              </h2>
              <span id={dialogHintId} className="text-meta text-ink-muted">
                Billed to this server&apos;s OpenRouter key.
              </span>
            </header>
            <div className="grid gap-4 p-5">
              <label className="grid gap-1">
                <span className={LABEL}>OpenRouter model</span>
                <input
                  data-testid={IDS.openRouterModel}
                  autoFocus
                  disabled={busy}
                  placeholder="google/gemini-2.5-flash-lite"
                  className="field font-mono"
                  value={model}
                  onChange={(event) => setModel(event.target.value)}
                />
              </label>
              <label className="grid gap-1">
                <span className={LABEL}>Name on this page</span>
                <input
                  data-testid={IDS.openRouterName}
                  disabled={busy}
                  className="field"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  <span className={LABEL}>Timeout (ms)</span>
                  <input
                    data-testid={IDS.openRouterTimeout}
                    type="number"
                    step="any"
                    inputMode="numeric"
                    disabled={busy}
                    className="field"
                    value={timeout}
                    onChange={(event) => setTimeoutText(event.target.value)}
                  />
                </label>
                <label className="grid gap-1">
                  <span className={LABEL}>Calls at once</span>
                  <input
                    data-testid={IDS.openRouterParallel}
                    type="number"
                    step="any"
                    inputMode="numeric"
                    disabled={busy}
                    className="field"
                    value={parallel}
                    onChange={(event) => setParallel(event.target.value)}
                  />
                </label>
              </div>
              <fieldset className="grid gap-1.5" disabled={busy}>
                <legend className={`mb-1 ${LABEL}`}>Languages it may translate</legend>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {view.languages.map((language) => (
                    <label
                      key={language.code}
                      data-testid={IDS.openRouterLanguage}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="checkbox"
                        checked={languages.includes(language.code)}
                        onChange={() => toggle(language.code)}
                      />
                      <span>{`${language.englishName} ${language.code}`}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-1.5">
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    data-testid={IDS.openRouterDenyData}
                    disabled={busy}
                    className="mt-1"
                    checked={denyData}
                    onChange={(event) => setDenyData(event.target.checked)}
                  />
                  <span>
                    Only use providers that don&apos;t keep the text{' '}
                    <code className="text-ink-muted">provider.data_collection = deny</code>
                  </span>
                </label>
                <label className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    data-testid={IDS.openRouterReasoningOff}
                    disabled={busy}
                    className="mt-1"
                    checked={reasoningOff}
                    onChange={(event) => setReasoningOff(event.target.checked)}
                  />
                  <span>
                    Turn reasoning off, for speed{' '}
                    <code className="text-ink-muted">reasoning.enabled = false</code>
                  </span>
                </label>
              </div>
              <p data-testid={IDS.openRouterLeavesNote} className="text-meta text-ink-muted">
                Live speech in these languages leaves this server once a pair or the default uses
                this model.
              </p>
              {error !== null && (
                <p
                  ref={alert}
                  role="alert"
                  tabIndex={-1}
                  data-testid={IDS.openRouterError}
                  className="text-meta text-bad outline-none"
                >
                  {error}
                </p>
              )}
            </div>
            <footer ref={pinFoot} className="dialog-foot flex flex-wrap justify-end gap-2">
              <button
                type="button"
                data-testid={IDS.openRouterCancel}
                disabled={busy}
                className="btn-ghost"
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid={IDS.openRouterSave}
                disabled={busy}
                className="btn-primary"
              >
                Add model
              </button>
            </footer>
          </form>
        </ModalDialog>
      )}
    </>
  );
}
