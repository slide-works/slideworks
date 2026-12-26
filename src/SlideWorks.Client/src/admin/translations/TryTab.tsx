import { useRef, useState, type ReactElement } from 'react';
import { ApiError, api } from '../../api/client';
import { LedgerHead } from '../../pages/decks/LedgerHead';
import { modelColour } from './modelColours';
import { NoModels } from './NoModels';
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
// An answer this slow reads amber: a caption is late by then.
const SLOW_MS = 2000;
const EARLIER_COLUMNS = [
  { label: 'Pair' },
  { label: 'Model' },
  { label: 'Time' },
  { label: 'Text' },
];
// How many earlier answers are kept.
const EARLIER_MAX = 20;

const SAMPLES = [
  {
    label: 'Release train',
    text: 'Next, how the team ships smaller changes every day.',
    from: 'en',
    to: 'th',
  },
  {
    label: 'Audience question (Thai)',
    text: 'คำถามจากผู้ฟังจะขึ้นบนจอหลังจากผู้พูดอนุมัติ',
    from: 'th',
    to: 'en',
  },
  { label: 'Short line', text: 'Any questions?', from: 'en', to: 'th' },
];

// An answer from before the latest Translate, for the table under the results.
export type EarlierTry = {
  key: number;
  pair: string;
  model: string;
  ms: number;
  text: string;
};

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

// The route live sentences of this pair take today.
const liveRoute = (view: AdminTranslationsView, { from, to }: { from: string; to: string }) =>
  view.routes.find(
    (cell) => (cell.a === from && cell.b === to) || (cell.a === to && cell.b === from),
  );

const timeTone = (ms: number) => (ms >= SLOW_MS ? 'text-warn' : 'text-ok');

// The model's name, with the OpenRouter chip when its speech goes there (SW-1261 C11).
function RunName({
  view,
  id,
  live,
}: {
  view: AdminTranslationsView;
  id: string | null;
  // Why live sentences go to this model, when they do.
  live?: string;
}): ReactElement {
  const hosted = id !== null && view.openRouterModels.some((model) => model.id === id);
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 font-semibold text-ink">
      {modelName(view, id)}
      {hosted && (
        <span data-testid={IDS.tryResultOpenRouter} className="pill bg-ink text-white">
          OpenRouter
        </span>
      )}
      {live !== undefined && <span className="pill pill-neutral">live uses this: {live}</span>}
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
  const id = result.modelId ?? run.modelId;
  const route = liveRoute(view, asked);
  // Only a picked model: as live, the line under the text already says how it was routed.
  // Kind 'none' still names the model it would have used: nothing is live for that pair.
  const live =
    run.modelId !== null && route?.kind !== 'none' && route?.modelId === run.modelId
      ? route.kind === 'override'
        ? 'pair override'
        : 'default'
      : undefined;
  return (
    <div
      data-testid={IDS.tryResult}
      className={`panel grid gap-1 border-l-4 px-4 py-3 text-meta ${modelColour(view.models, id)?.edge}`}
    >
      <RunName view={view} id={id} live={live} />
      {message === null ? (
        <>
          <p data-testid={IDS.tryResultText} className="text-base text-ink">
            {result.text}
          </p>
          <p data-testid={IDS.tryResultMeta} className="font-mono text-ink-muted">
            <span className={`font-semibold ${timeTone(result.ms)}`}>{result.ms} ms</span> · tokens{' '}
            {result.tokensIn} → {result.tokensOut} ·{' '}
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

function EarlierTries({ tries }: { tries: EarlierTry[] }): ReactElement {
  return (
    <div className="grid grid-cols-1 gap-2">
      <h3 className="text-meta font-semibold text-ink">Earlier tries</h3>
      <div className="panel relative overflow-x-auto">
        <table aria-label="Earlier tries" className="w-full border-collapse text-meta">
          <LedgerHead columns={EARLIER_COLUMNS} />
          <tbody>
            {tries.map((one) => (
              <tr key={one.key} className="border-b border-edge align-top last:border-b-0">
                <td className="px-3 py-2 font-mono whitespace-nowrap text-ink-muted">{one.pair}</td>
                <td className="px-3 py-2 text-ink">{one.model}</td>
                <td className={`px-3 py-2 font-mono whitespace-nowrap ${timeTone(one.ms)}`}>
                  {one.ms} ms
                </td>
                <td className="px-3 py-2 wrap-anywhere text-ink">{one.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// The Try it tab (SW-943 K9, K11): translate a sentence with the real engine. Its answer is not a view, so it never goes
// through `apply`. "Both" sends one request per model at once and shows each result as it arrives.
export function TryTab(props: AdminTranslationsPartProps): ReactElement {
  return props.view.models.length === 0 ? <NoModels {...props} /> : <TryForm {...props} />;
}

function TryForm({ view }: AdminTranslationsPartProps): ReactElement {
  const [text, setText] = useState('');
  const [from, setFrom] = useState(view.languages[0]?.code ?? '');
  const [to, setTo] = useState(view.languages[1]?.code ?? '');
  const [mode, setMode] = useState(AS_LIVE);
  const [runs, setRuns] = useState<Run[]>([]);
  const [asked, setAsked] = useState({ from, to });
  const [running, setRunning] = useState(false);
  const generation = useRef(0);
  const [earlier, setEarlier] = useState<EarlierTry[]>([]);
  const kept = useRef(0);

  // The answers on screen move to the table as the next Translate replaces them.
  const keep = () => {
    const answered = runs.flatMap((run) => {
      if (run.state.kind !== 'done' || run.state.result.text === null) return [];
      const { result } = run.state;
      return [
        {
          key: ++kept.current,
          pair: `${asked.from} → ${asked.to}`,
          model: modelName(view, result.modelId ?? run.modelId),
          ms: result.ms,
          text: result.text!,
        },
      ];
    });
    setEarlier((before) => [...answered, ...before].slice(0, EARLIER_MAX));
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
          {language.name === language.englishName
            ? language.name
            : `${language.englishName} ${language.name}`}
        </option>
      ))}
    </select>
  );

  const offers = (code: string) => view.languages.some((language) => language.code === code);
  const live = liveRoute(view, { from, to });

  const modes = [
    {
      value: AS_LIVE,
      label: live?.modelId
        ? `As live: ${modelName(view, live.modelId)}${live.kind === 'none' ? ' (down)' : ''}`
        : 'As live',
    },
    ...view.models.map((model) => ({ value: model.id, label: model.displayName })),
    {
      value: BOTH,
      label:
        view.models.length >= ALL_FROM
          ? `All ${view.models.length}, side by side`
          : 'Both, side by side',
    },
  ];

  // The tab stays mounted while another is open, so the picked model may have been removed since.
  const picked = modes.some((one) => one.value === mode) ? mode : AS_LIVE;

  const translate = () => {
    if (running) return;
    const targets: (string | null)[] =
      picked === AS_LIVE
        ? [null]
        : picked === BOTH
          ? view.models.map((model) => model.id)
          : [picked];
    const mine = ++generation.current;
    const body = { text, from, to };
    keep();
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

  return (
    <div data-testid={IDS.tryTab} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {languageSelect('From', IDS.tryFrom, from, setFrom)}
          <button
            type="button"
            aria-label="Swap languages"
            title="Swap languages"
            className="btn-ghost"
            onClick={() => {
              setFrom(to);
              setTo(from);
            }}
          >
            ⇄
          </button>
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
        <div className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
          Samples:
          {SAMPLES.filter((sample) => offers(sample.from) && offers(sample.to)).map((sample) => (
            <button
              key={sample.label}
              type="button"
              className="rounded-full bg-panel-2 px-2.5 py-1 text-ink hover:bg-accent-soft"
              onClick={() => {
                setText(sample.text);
                setFrom(sample.from);
                setTo(sample.to);
              }}
            >
              {sample.label}
            </button>
          ))}
        </div>
        <div
          role="radiogroup"
          aria-label="Model"
          data-testid={IDS.tryMode}
          className="flex flex-wrap gap-2"
        >
          {modes.map((one) => (
            <label
              key={one.value}
              data-testid={IDS.tryModeOption}
              className={`btn-ghost gap-2 ${picked === one.value ? 'border-accent bg-accent-soft text-accent-dark' : ''}`}
            >
              <input
                type="radio"
                name="try-mode"
                value={one.value}
                checked={picked === one.value}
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
      <div className="grid grid-cols-1 content-start gap-3">
        {runs.map((run) => (
          <RunCard key={run.key} run={run} view={view} asked={asked} />
        ))}
        {earlier.length > 0 && <EarlierTries tries={earlier} />}
      </div>
    </div>
  );
}
