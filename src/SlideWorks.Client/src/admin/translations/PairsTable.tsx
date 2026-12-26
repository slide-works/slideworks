import { useEffect, useRef, useState, type ReactElement } from 'react';
import { api } from '../../api/client';
import { LedgerHead } from '../../pages/decks/LedgerHead';
import { modelOptionLabel } from './modelLabels';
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

const SELECT = 'field max-w-full min-w-0 py-1.5 disabled:opacity-60';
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
  orphanName?: string;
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
          {props.orphanName ?? orphanId} (not configured)
        </option>
      )}
      {view.models.map((model) => {
        const missing = missingLanguage(model, picked, view.languages);
        return (
          <option key={model.id} value={model.id} disabled={missing !== undefined}>
            {missing === undefined
              ? modelOptionLabel(model)
              : `${modelOptionLabel(model)}: no ${missing.englishName}`}
          </option>
        );
      })}
    </select>
  );
}

function modelName(view: AdminTranslationsView, id: string): string {
  return view.models.find((model) => model.id === id)?.displayName ?? id;
}

// The K11 warning lines for one row, from the flags the server sent, and the note that is only for information.
function warnings(view: AdminTranslationsView, row: AdminPairRow) {
  const lines: string[] = [];
  // With no default model there is nothing to name, so the lines leave the default out (D23).
  const fallback = view.defaultModelId === null ? null : modelName(view, view.defaultModelId);
  const model = modelName(view, row.modelId);
  const removed = view.removedModels.find((one) => one.id === row.modelId);
  if (removed !== undefined) {
    lines.push(
      fallback === null
        ? `${removed.displayName} was removed. Change or remove this row.`
        : `${removed.displayName} was removed. ${fallback} (the default) is used until you change or remove this row.`,
    );
  } else if (!row.modelConfigured) {
    lines.push(
      fallback === null
        ? 'This model is no longer in the server config. Change or remove this row.'
        : `This model is no longer in the server config. ${fallback} (the default) is used until you change or remove this row.`,
    );
  } else if (!row.modelUp && row.effectiveKind === 'fallbackToDefault' && fallback !== null) {
    lines.push(
      `${model} is down: ${fallback} (the default) translates this pair until it is back.`,
    );
  } else if (!row.modelUp && (row.effectiveKind === 'none' || fallback === null)) {
    lines.push(`${model} is unreachable: this pair isn't being translated right now.`);
  }
  const noted = lines.map((text) => ({ text, muted: false }));
  if (row.sameAsDefault) {
    noted.push({
      text: `Same as the default today. Kept on ${model} if the default changes.`,
      muted: true,
    });
  }
  return noted;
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
  const addButton = useRef<HTMLButtonElement>(null);
  // Controls are disabled while a save runs and a disabled control can't take focus, so focus moves once they are back.
  const focusTarget = useRef<(() => HTMLElement | null | undefined) | null>(null);

  useEffect(() => {
    if (busy || focusTarget.current === null) return;
    focusTarget.current()?.focus();
    focusTarget.current = null;
  }, [busy]);

  type Focus = () => HTMLElement | null | undefined;
  const inRow =
    (key: string, selector: string): Focus =>
    () =>
      rows.current.get(key)?.querySelector<HTMLElement>(selector);

  const name = (code: string) =>
    view.languages.find((language) => language.code === code)?.englishName ?? code;
  const label = (row: AdminPairRow) => `${name(row.a)} ↔ ${name(row.b)}`;

  // `onSaved` and `onRefused` say where focus goes once the controls are back: the changed row after a save, and
  // the control that started the call after a refusal, so the message sits next to focus.
  async function save(
    call: Promise<AdminTranslationsView>,
    onSaved: Focus,
    onRefused: Focus,
  ): Promise<string | null> {
    setBusy(true);
    try {
      const message = await apply(call);
      focusTarget.current = message === null ? onSaved : onRefused;
      return message;
    } finally {
      setBusy(false);
    }
  }

  // The server sorts a and b, so the new row may sit under either order.
  const newRow: Focus = () =>
    rows.current.get(`${first}/${second}`) ??
    rows.current.get(`${second}/${first}`) ??
    addFirst.current;

  async function add() {
    setAddError(null);
    const message = await save(
      api.post<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs`, {
        a: first,
        b: second,
        modelId,
      }),
      newRow,
      () => addButton.current,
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
    const key = pairKey(row);
    const message = await save(
      api.put<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs/${row.a}/${row.b}`, {
        modelId: next,
      }),
      () => rows.current.get(key),
      inRow(key, 'select'),
    );
    if (message !== null) {
      setRowError({ key, message });
      return;
    }
    toast('Saved.');
  }

  async function remove(row: AdminPairRow) {
    setRowError(null);
    const key = pairKey(row);
    const message = await save(
      api.del<AdminTranslationsView>(`${ADMIN_TRANSLATIONS_API}/pairs/${row.a}/${row.b}`),
      () => addFirst.current,
      inRow(key, 'button'),
    );
    if (message !== null) {
      setRowError({ key, message });
      return;
    }
    toast('Removed. That pair now uses the default.');
  }

  // A language change can grey the picked model out, and any change makes the last refusal stale.
  function pickLanguage(which: 'first' | 'second', code: string) {
    const codes = which === 'first' ? [code, second] : [first, code];
    const card = view.models.find((model) => model.id === modelId);
    if (
      card !== undefined &&
      missingLanguage(
        card,
        codes.filter((one) => one !== ''),
        view.languages,
      ) !== undefined
    ) {
      setModelId('');
    }
    setAddError(null);
    if (which === 'first') setFirst(code);
    else setSecond(code);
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
        <table className="cards w-full border-collapse text-meta">
          <LedgerHead columns={COLUMNS} />
          <tbody>
            {view.pairs.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="card-line px-3 py-3 text-ink-muted">
                  {view.defaultModelId === null
                    ? 'No overrides, and no default model: nothing is translated.'
                    : `No overrides. ${modelName(view, view.defaultModelId)} translates every pair.`}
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
                  <td className="card-title px-3 py-2.5">
                    <span className="font-semibold text-ink">{label(row)}</span>
                  </td>
                  <td className="card-line px-3 py-2">
                    <ModelSelect
                      testId={IDS.pairModelSelect}
                      label={`Model for ${label(row)}`}
                      value={row.modelId}
                      picked={[row.a, row.b]}
                      view={view}
                      orphanId={row.modelConfigured ? undefined : row.modelId}
                      disabled={busy}
                      orphanName={
                        view.removedModels.find((one) => one.id === row.modelId)?.displayName
                      }
                      onChange={(next) => void change(row, next)}
                    />
                    {warnings(view, row).map((line) => (
                      <p
                        key={line.text}
                        data-testid={IDS.pairWarning}
                        className={`mt-1 max-w-md text-meta ${line.muted ? 'text-ink-muted' : 'text-warn'}`}
                      >
                        {line.text}
                      </p>
                    ))}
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
                  <td
                    data-testid={IDS.pairGlossary}
                    className="card-line px-3 py-2.5 text-ink-muted"
                  >
                    {card === undefined
                      ? '–'
                      : card.glossary
                        ? 'Glossary and context sent'
                        : 'Text only: no glossary or context'}
                  </td>
                  <td
                    data-testid={IDS.pairChanged}
                    data-label="Changed"
                    className="px-3 py-2.5 font-mono text-[12.5px] whitespace-nowrap text-ink-muted"
                  >
                    {row.changedBy === null
                      ? row.changedLabel
                      : `${row.changedLabel} by ${row.changedBy}`}
                  </td>
                  <td className="card-actions px-3 py-2 text-right">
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
            onChange={(event) => pickLanguage('first', event.target.value)}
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
            onChange={(event) => pickLanguage('second', event.target.value)}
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
            onChange={(next) => {
              setAddError(null);
              setModelId(next);
            }}
          />
          <button
            ref={addButton}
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
