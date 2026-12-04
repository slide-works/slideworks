import { useRef, useState, type ReactElement } from 'react';
import { ApiError, api } from '../../api/client';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type {
  AdminModelCard,
  AdminTranslationsPartProps,
  AdminTranslationsView,
  RouteKind,
  TranslationTryRequest,
  TranslationTryResult,
} from './types';
import { ADMIN_TRANSLATIONS_API, UNREACHABLE } from './useAdminTranslations';

const AS_LIVE = 'live';
const BOTH = 'both';
const MAX_TEXT = 500;
// From this many models the last mode reads "All n" instead of "Both".
const ALL_FROM = 3;

// One request of a Try: the model it forces (null: as live) and what has come back so far.
type Run = {
  key: string;
  // The model forced for this request; null when as live.
  modelId: string | null;
  state:
    | { kind: 'running' }
    | { kind: 'done'; result: TranslationTryResult }
    | { kind: 'failed'; message: string };
};

// How the engine routed the call (K11, D22); a call that matched no route says nothing.
const ROUTE_LABELS: Record<RouteKind, string | null> = {
  override: 'Pair override',
  default: 'Default model',
  fallbackToDefault: "Default model (the override's model is down)",
  forced: 'Picked in Try it',
  none: null,
};

const englishName = (view: AdminTranslationsView, code: string) =>
  view.languages.find((language) => language.code === code)?.englishName ?? code;

function modelName(view: AdminTranslationsView, id: string | null): string {
  if (id === null) return 'The live model';
  return view.models.find((model) => model.id === id)?.displayName ?? id;
}

// The outcome worded from view fields (K11). Null for a translation, which is shown as its text.
function outcomeMessage(
  view: AdminTranslationsView,
  result: TranslationTryResult,
  asked: { from: string; to: string },
  forced: string | null,
): { title: string | null; body: string } | null {
  const id = result.modelId ?? forced;
  const name = modelName(view, id);
  const card: AdminModelCard | undefined = view.models.find((model) => model.id === id);
  switch (result.outcome) {
    case 'translated':
      return null;
    case 'notSupported': {
      // The languages of the pair the model doesn't list; with no card to ask, the target is the one named.
      const missing =
        card === undefined
          ? [asked.to]
          : [asked.from, asked.to].filter((code) => !card.languages.includes(code));
      const names = missing.map((code) => englishName(view, code)).join(' or ');
      return {
        title: null,
        body: `${name} has no ${names}. Live sentences never go to it for this pair.`,
      };
    }
    case 'unreachable':
      return { title: null, body: `Couldn't reach ${name}.` };
    case 'timedOut':
      return {
        title: `${name} timed out`,
        body: card === undefined ? 'No answer in time.' : `No answer within ${card.timeoutMs} ms.`,
      };
    case 'notConfigured':
      return { title: null, body: 'No model translates this pair.' };
  }
}

// The model's name, with the OpenRouter chip when its speech goes there (SW-1261 C11).
function RunName({ view, id }: { view: AdminTranslationsView; id: string | null }): ReactElement {
  const hosted = id !== null && view.openRouterModels.some((model) => model.id === id);
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 font-semibold text-ink">
      {modelName(view, id)}
      {hosted && (
        <span
          data-testid={IDS.tryResultOpenRouter}
          className="rounded-full bg-panel-2 px-2 text-ink-muted"
        >
          OpenRouter
        </span>
      )}
    </p>
  );
}

function RunCard({
  run,
  view,
  asked,
}: {
  run: Run;
  view: AdminTranslationsView;
  asked: { from: string; to: string };
}): ReactElement {
  if (run.state.kind === 'running') {
    return (
      <div data-testid={IDS.tryResult} className="panel px-4 py-3 text-meta text-ink-muted">
        <RunName view={view} id={run.modelId} />
        <p>Translating…</p>
      </div>
    );
  }
  if (run.state.kind === 'failed') {
    return (
      <div data-testid={IDS.tryResult} className="panel px-4 py-3 text-meta">
        <RunName view={view} id={run.modelId} />
        <p role="alert" data-testid={IDS.tryError} className="text-bad">
          {run.state.message}
        </p>
      </div>
    );
  }
  const { result } = run.state;
  const message = outcomeMessage(view, result, asked, run.modelId);
  return (
    <div data-testid={IDS.tryResult} className="panel grid gap-1 px-4 py-3 text-meta">
      <RunName view={view} id={result.modelId ?? run.modelId} />
      {message === null ? (
        <>
          <p data-testid={IDS.tryResultText} className="text-base text-ink">
            {result.text}
          </p>
          <p data-testid={IDS.tryResultMeta} className="font-mono text-ink-muted">
            {result.ms} ms · tokens {result.tokensIn} → {result.tokensOut} ·{' '}
            {[result.glossarySent ? 'Glossary sent' : 'No glossary sent', ROUTE_LABELS[result.via]]
              .filter((part) => part !== null)
              .join(' · ')}
          </p>
        </>
      ) : (
        <div data-testid={IDS.tryOutcome} data-outcome={result.outcome} className="text-bad">
          {message.title !== null && <p className="font-semibold">{message.title}</p>}
          <p>{message.body}</p>
        </div>
      )}
    </div>
  );
}

// The Try it tab (SW-943 K9, K11): translate a sentence with the real engine. Its answer is not a view, so it never goes
// through `apply`. "Both" sends one request per model at once and shows each result as it arrives.
export function TryTab({ view }: AdminTranslationsPartProps): ReactElement {
  const [text, setText] = useState('');
  const [from, setFrom] = useState(view.languages[0]?.code ?? '');
  const [to, setTo] = useState(view.languages[1]?.code ?? '');
  const [mode, setMode] = useState(AS_LIVE);
  const [runs, setRuns] = useState<Run[]>([]);
  const [asked, setAsked] = useState({ from, to });
  const [running, setRunning] = useState(false);
  const generation = useRef(0);

  const translate = () => {
    if (running) return;
    const targets: (string | null)[] =
      mode === AS_LIVE ? [null] : mode === BOTH ? view.models.map((model) => model.id) : [mode];
    const mine = ++generation.current;
    const body = { text, from, to };
    setAsked({ from, to });
    setRunning(true);
    setRuns(
      targets.map((modelId) => ({ key: modelId ?? AS_LIVE, modelId, state: { kind: 'running' } })),
    );
    const settle = (modelId: string | null, state: Run['state']) => {
      if (generation.current !== mine) return;
      setRuns((current) =>
        current.map((run) => (run.modelId === modelId ? { ...run, state } : run)),
      );
    };
    const calls = targets.map(async (modelId) => {
      const request: TranslationTryRequest = modelId === null ? body : { ...body, modelId };
      try {
        const result = await api.post<TranslationTryResult>(
          `${ADMIN_TRANSLATIONS_API}/try`,
          request,
        );
        settle(modelId, { kind: 'done', result });
      } catch (error) {
        settle(modelId, {
          kind: 'failed',
          message: error instanceof ApiError ? error.message : UNREACHABLE,
        });
      }
    });
    void Promise.all(calls).then(() => {
      if (generation.current === mine) setRunning(false);
    });
  };

  const languageSelect = (
    label: string,
    testId: string,
    value: string,
    set: (v: string) => void,
  ) => (
    <select
      aria-label={label}
      data-testid={testId}
      className="field"
      value={value}
      onChange={(event) => set(event.target.value)}
    >
      {view.languages.map((language) => (
        <option key={language.code} value={language.code}>
          {language.englishName} {language.name}
        </option>
      ))}
    </select>
  );

  const modes = [
    { value: AS_LIVE, label: 'As live' },
    ...view.models.map((model) => ({ value: model.id, label: model.displayName })),
    {
      value: BOTH,
      label:
        view.models.length >= ALL_FROM
          ? `All ${view.models.length}, side by side`
          : 'Both, side by side',
    },
  ];

  return (
    <div data-testid={IDS.tryTab} className="grid gap-4 md:grid-cols-2">
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {languageSelect('From', IDS.tryFrom, from, setFrom)}
          <span aria-hidden="true">→</span>
          {languageSelect('To', IDS.tryTo, to, setTo)}
        </div>
        <textarea
          aria-label="Text to translate"
          data-testid={IDS.tryText}
          className="field min-h-28"
          maxLength={MAX_TEXT}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div
          role="radiogroup"
          aria-label="Model"
          data-testid={IDS.tryMode}
          className="flex flex-wrap gap-2"
        >
          {modes.map((one) => (
            <label key={one.value} data-testid={IDS.tryModeOption} className="btn-ghost gap-2">
              <input
                type="radio"
                name="try-mode"
                value={one.value}
                checked={mode === one.value}
                onChange={() => setMode(one.value)}
              />
              {one.label}
            </label>
          ))}
        </div>
        <div>
          <button
            type="button"
            data-testid={IDS.tryTranslate}
            className="btn-primary"
            disabled={running || text === '' || from === to}
            onClick={translate}
          >
            Translate
          </button>
        </div>
        <p data-testid={IDS.tryFooter} className="text-meta text-ink-muted">
          Try it calls the real engine and is counted in metrics as source=try. No slide glossary is
          sent from here.
          {view.openRouterModels.length > 0 &&
            " The OpenRouter models are charged to the server's OpenRouter key."}
        </p>
      </div>
      <div className="grid content-start gap-3">
        {runs.map((run) => (
          <RunCard key={run.key} run={run} view={view} asked={asked} />
        ))}
      </div>
    </div>
  );
}
