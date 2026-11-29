import { useEffect, useRef, useState, type ReactElement } from 'react';
import { api } from '../../api/client';
import { LedgerHead } from '../../pages/decks/LedgerHead';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type {
  AdminLanguage,
  AdminModelCard,
  AdminPairRow,
  AdminTranslationsPartProps,
  AdminTranslationsView,
} from './types';
import { ADMIN_TRANSLATIONS_API } from './useAdminTranslations';

const COLUMNS = [
  { label: 'Pair' },
  { label: 'Model' },
  { label: 'Glossary' },
  { label: 'Changed' },
  { label: 'Remove', hidden: true },
];

const SELECT = 'field min-w-0 py-1.5 disabled:opacity-60';
const pairKey = (row: { a: string; b: string }) => `${row.a}/${row.b}`;

// The client's only model check, a hint: a model is greyed when its card doesn't list one of the picked codes.
// The server still refuses.
function missingLanguage(
  model: AdminModelCard,
  codes: string[],
  languages: AdminLanguage[],
): AdminLanguage | undefined {
  const code = codes.find((one) => !model.languages.includes(one));
  return languages.find((language) => language.code === code);
}

type ModelSelectProps = {
  testId: string;
  label: string;
  value: string;
  picked: string[];
  view: AdminTranslationsView;
  // A row whose model left the config keeps it as a greyed option so the select still shows it.
  orphanId?: string;
  placeholder?: string;
  disabled: boolean;
  onChange(modelId: string): void;
};

function ModelSelect(props: ModelSelectProps) {
  const { view, picked, orphanId, placeholder } = props;
  return (
    <select
      data-testid={props.testId}
      aria-label={props.label}
      value={props.value}
      disabled={props.disabled}
      className={SELECT}
      onChange={(event) => props.onChange(event.target.value)}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {orphanId !== undefined && (
        <option value={orphanId} disabled>
          {orphanId}
        </option>
      )}
      {view.models.map((model) => {
        const missing = missingLanguage(model, picked, view.languages);
        return (
          <option key={model.id} value={model.id} disabled={missing !== undefined}>
            {missing === undefined
              ? model.displayName
              : `${model.displayName}: no ${missing.englishName}`}
          </option>
        );
      })}
    </select>
  );
}

function modelName(view: AdminTranslationsView, id: string | null): string {
  return view.models.find((model) => model.id === id)?.displayName ?? id ?? '';
}

// The K11 warning lines for one row, from the flags the server sent.
function warnings(view: AdminTranslationsView, row: AdminPairRow): string[] {
  const lines: string[] = [];
  const fallback = modelName(view, view.defaultModelId);
  const model = modelName(view, row.modelId);
  if (!row.modelConfigured) {
    lines.push(
      `This model is no longer in the server config. ${fallback} (the default) is used until you change or remove this row.`,
    );
  } else if (!row.modelUp && row.effectiveKind === 'fallbackToDefault') {
    lines.push(
      `${model} is down: ${fallback} (the default) translates this pair until it is back.`,
    );
  } else if (!row.modelUp && row.effectiveKind === 'none') {
    lines.push(`${model} is unreachable: this pair isn't being translated right now.`);
  }
  if (row.sameAsDefault) {
    lines.push(`Same as the default today. Kept on ${model} if the default changes.`);
  }
  return lines;
}

// The language pair overrides (SW-943 C2): the rows, and the add row below them. Every write goes through `apply` and
// toasts K11's text; a refusal shows as `apply` resolved it. Controls are inert while a save runs.
export const PairsTable: (props: AdminTranslationsPartProps) => ReactElement = ({
  view,
  apply,
  toast,
}) => {
  const [busy, setBusy] = useState(false);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [modelId, setModelId] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ key: string; message: string } | null>(null);
  const rows = useRef(new Map<string, HTMLTableRowElement>());
  const addFirst = useRef<HTMLSelectElement>(null);
  // Controls are disabled while a save runs and a disabled control can't take focus, so focus moves once they are back.
  const focusTarget = useRef<string | null>(null);

  useEffect(() => {
    if (busy || focusTarget.current === null) return;
    if (focusTarget.current === 'add') addFirst.current?.focus();
    else rows.current.get(focusTarget.current)?.focus();
    focusTarget.current = null;
  }, [busy]);

  const name = (code: string) =>
    view.languages.find((language) => language.code === code)?.englishName ?? code;
  const label = (row: AdminPairRow) => `${name(row.a)} ↔ ${name(row.b)}`;

  async function save(
    call: Promise<AdminTranslationsView>,
    focusAfter: string | null = null,
  ): Promise<string | null> {
    setBusy(true);
    try {
      const message = await apply(call);
      if (message === null) focusTarget.current = focusAfter;
      return message;
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    setAddError(null);
    const message = await save(
      api.post<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs`, {
        a: first,
        b: second,
        modelId,
      }),
    );
    if (message !== null) {
      setAddError(message);
      return;
    }
    toast('Saved. The next sentence in that pair uses it.');
    setFirst('');
    setSecond('');
    setModelId('');
  }

  async function change(row: AdminPairRow, next: string) {
    setRowError(null);
    const message = await save(
      api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs/${row.a}/${row.b}`, {
        modelId: next,
      }),
      pairKey(row),
    );
    if (message !== null) {
      setRowError({ key: pairKey(row), message });
      return;
    }
    toast('Saved.');
  }

  async function remove(row: AdminPairRow) {
    setRowError(null);
    const message = await save(
      api.del<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs/${row.a}/${row.b}`),
      'add',
    );
    if (message !== null) {
      setRowError({ key: pairKey(row), message });
      return;
    }
    toast('Removed. That pair now uses the default.');
  }

  const picked = [first, second].filter((code) => code !== '');
  const languageOptions = view.languages.map((language) => (
    <option key={language.code} value={language.code}>
      {language.englishName}
    </option>
  ));

  return (
    <section data-testid={IDS.pairsTable} className="grid gap-2">
      <h2 className="text-base font-semibold text-ink">Language pair overrides</h2>
      <div className="panel overflow-x-auto">
        <table className="w-full border-collapse text-meta">
          <LedgerHead columns={COLUMNS} />
          <tbody>
            {view.pairs.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="px-3 py-3 text-ink-muted">
                  {`No overrides. ${modelName(view, view.defaultModelId)} translates every pair.`}
                </td>
              </tr>
            )}
            {view.pairs.map((row) => {
              const key = pairKey(row);
              const card = view.models.find((model) => model.id === row.modelId);
              return (
                <tr
                  key={key}
                  data-testid={IDS.pairRow}
                  data-pair={key}
                  tabIndex={-1}
                  ref={(element) => {
                    if (element === null) rows.current.delete(key);
                    else rows.current.set(key, element);
                  }}
                  className="border-b border-edge align-top outline-none"
                >
                  <td className="px-3 py-2.5">
                    <span className="font-semibold text-ink">{label(row)}</span>
                    {warnings(view, row).map((line) => (
                      <p
                        key={line}
                        data-testid={IDS.pairWarning}
                        className="mt-1 text-meta text-warn"
                      >
                        {line}
                      </p>
                    ))}
                  </td>
                  <td className="px-3 py-2">
                    <ModelSelect
                      testId={IDS.pairModelSelect}
                      label={`Model for ${label(row)}`}
                      value={row.modelId}
                      picked={[row.a, row.b]}
                      view={view}
                      orphanId={row.modelConfigured ? undefined : row.modelId}
                      disabled={busy}
                      onChange={(next) => void change(row, next)}
                    />
                    {rowError?.key === key && (
                      <p
                        role="alert"
                        data-testid={IDS.pairRowError}
                        className="mt-1.5 text-meta text-bad"
                      >
                        {rowError.message}
                      </p>
                    )}
                  </td>
                  <td data-testid={IDS.pairGlossary} className="px-3 py-2.5 text-ink-muted">
                    {card === undefined
                      ? ''
                      : card.glossary
                        ? 'Glossary and context sent'
                        : 'Text only: no glossary or context'}
                  </td>
                  <td
                    data-testid={IDS.pairChanged}
                    className="px-3 py-2.5 font-mono text-[12.5px] whitespace-nowrap text-ink-muted"
                  >
                    {row.changedBy === null
                      ? row.changedLabel
                      : `${row.changedLabel} by ${row.changedBy}`}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      data-testid={IDS.pairRemove}
                      aria-label={`Remove ${label(row)}`}
                      disabled={busy}
                      className="btn-ghost"
                      onClick={() => void remove(row)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <form
          className="flex flex-wrap items-center gap-2 border-t border-edge px-3 py-2.5"
          onSubmit={(event) => {
            event.preventDefault();
            void add();
          }}
        >
          <select
            ref={addFirst}
            data-testid={IDS.pairAddFirst}
            aria-label="First language"
            value={first}
            disabled={busy}
            className={SELECT}
            onChange={(event) => setFirst(event.target.value)}
          >
            <option value="">First language</option>
            {languageOptions}
          </select>
          <span aria-hidden="true">↔</span>
          <select
            data-testid={IDS.pairAddSecond}
            aria-label="Second language"
            value={second}
            disabled={busy}
            className={SELECT}
            onChange={(event) => setSecond(event.target.value)}
          >
            <option value="">Second language</option>
            {languageOptions}
          </select>
          <ModelSelect
            testId={IDS.pairAddModel}
            label="Model for the new pair"
            value={modelId}
            picked={picked}
            view={view}
            placeholder="Model"
            disabled={busy}
            onChange={setModelId}
          />
          <button
            type="submit"
            data-testid={IDS.pairAdd}
            disabled={busy || first === '' || second === '' || modelId === ''}
            className="btn-primary"
          >
            Add
          </button>
          {addError !== null && (
            <p
              role="alert"
              data-testid={IDS.pairAddError}
              className="basis-full text-meta text-bad"
            >
              {addError}
            </p>
          )}
        </form>
      </div>
    </section>
  );
};
