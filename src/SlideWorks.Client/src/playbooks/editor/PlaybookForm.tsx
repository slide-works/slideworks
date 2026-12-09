import { useState, type FormEvent } from 'react';
import { useLooks } from '../../look/useLooks';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type {
  PlaybookEditorView,
  PlaybookInput,
  PlaybookTemplateView,
  PlaybookWrite,
} from '../types';
import { InputsTable } from './InputsTable';
import {
  NAME_LIMIT,
  PROMPT_LIMIT,
  PROMPT_STARTER,
  PURPOSE_LIMIT,
  SHORT_NAME_LIMIT,
  badInputName,
  suggestShortName,
} from './promptStarter';
import { usePlaybookSave } from './usePlaybookSave';

export type PlaybookFormProps = {
  view: PlaybookEditorView;
  isNew: boolean;
  // Replaces the editor's `view`. A new playbook's form also navigates to /playbooks/{id} itself.
  onSaved(next: PlaybookEditorView): void;
};

type Draft = {
  name: string;
  shortName: string;
  purpose: string;
  template: string | null;
  prompt: string;
  inputs: PlaybookInput[];
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';
const WHY: Record<string, string> = {
  notShared: 'not shared with you',
  missing: 'no longer there',
};

// A new playbook's prompt starts as the outline; a saved one's as it was saved.
const draftOf = (view: PlaybookEditorView, isNew: boolean): Draft => ({
  name: view.name,
  shortName: view.shortName,
  purpose: view.purpose,
  template: view.template?.ref ?? null,
  prompt: isNew && view.prompt === '' ? PROMPT_STARTER : view.prompt,
  inputs: view.inputs,
});

// What the amber state says about a template the person can't use, or null when it is fine.
function unusable(template: PlaybookTemplateView | null): string | null {
  if (template === null || template.usable) return null;
  return template.reason === 'archived'
    ? 'Archived'
    : `Not usable: ${WHY[template.reason ?? ''] ?? 'unavailable'}`;
}

// The form: name, short name, purpose, template picker, the prompt and the inputs table; read-only when `view.canEdit` is
// false. Save is held back until name, short name, purpose and prompt are filled.
export function PlaybookForm({ view, isNew, onSaved }: PlaybookFormProps) {
  const readOnly = !view.canEdit;
  const [draft, setDraft] = useState<Draft>(() => draftOf(view, isNew));
  const [shortEdited, setShortEdited] = useState(!isNew);
  // The form follows `view` when the editor replaces it (after a save, or "Reload theirs").
  const [seen, setSeen] = useState(view);
  if (seen !== view) {
    setSeen(view);
    setDraft(draftOf(view, isNew));
  }

  const { saving, failure, conflict, save, saveOver, reloadTheirs } = usePlaybookSave({
    view,
    isNew,
    onSaved,
  });
  const looks = useLooks();

  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const write = (): PlaybookWrite => draft;
  const over = draft.prompt.length - PROMPT_LIMIT;
  const count = draft.prompt.length.toLocaleString('en-US');
  const filled = [draft.name, draft.shortName, draft.purpose, draft.prompt].every(
    (value) => value.trim() !== '',
  );
  const inputsOk =
    draft.inputs.every((row) => row.name !== '' && row.description.trim() !== '') &&
    badInputName(draft.inputs) === null;
  const canSave = !readOnly && !saving && filled && over <= 0 && inputsOk;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave) void save(write());
  };

  // The server's message goes under the field its refusal names; one about no field shows at the top.
  const fields = ['name', 'shortName', 'purpose', 'template', 'prompt', 'inputs'];
  const under = (field: string) =>
    failure?.field === field ? (
      <p role="alert" className="text-meta text-bad">
        {failure.message}
      </p>
    ) : null;
  const general = failure !== null && !fields.includes(failure.field ?? '');

  const options = looks.kind === 'loaded' ? looks.looks.templates : [];
  const known = options.some((option) => option.ref === draft.template);
  const current =
    view.template !== null && view.template.ref === draft.template ? view.template : null;
  const warning = unusable(current);
  const templateName =
    options.find((option) => option.ref === draft.template)?.label ?? current?.name ?? null;

  return (
    <form
      data-testid={PLAYBOOKS_TEST_IDS.form}
      aria-label={isNew ? 'New playbook' : view.name}
      className="grid gap-4"
      onSubmit={submit}
    >
      <div className="flex items-center gap-3">
        <h2 className="text-base font-bold text-ink">Playbook</h2>
        {!readOnly && (
          <button
            type="submit"
            data-testid={PLAYBOOKS_TEST_IDS.save}
            className="btn-primary ml-auto py-1.5"
            disabled={!canSave}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        )}
      </div>

      {general && (
        <p role="alert" className="text-meta text-bad">
          {failure.message}
        </p>
      )}

      {conflict !== null && (
        <div
          role="alert"
          aria-label="Changed while you were editing"
          data-testid={PLAYBOOKS_TEST_IDS.conflictCard}
          className="panel grid gap-2 p-3"
        >
          <b className="text-ink">Changed while you were editing</b>
          <p className="text-meta text-ink-muted">
            Saved {conflict.lastEdit}, after you opened it.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid={PLAYBOOKS_TEST_IDS.reloadTheirs}
              className="btn-ghost"
              onClick={reloadTheirs}
            >
              Reload theirs
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!canSave}
              onClick={() => void saveOver(write())}
            >
              Save mine over it
            </button>
          </div>
        </div>
      )}

      <label className="grid gap-1">
        <span className={LABEL}>Name</span>
        <input
          data-testid={PLAYBOOKS_TEST_IDS.name}
          className="field"
          maxLength={NAME_LIMIT}
          value={draft.name}
          readOnly={readOnly}
          onChange={(event) => {
            const name = event.target.value;
            change(shortEdited ? { name } : { name, shortName: suggestShortName(name) });
          }}
        />
        {under('name')}
      </label>

      <label className="grid gap-1">
        <span className={LABEL}>Short name</span>
        <input
          data-testid={PLAYBOOKS_TEST_IDS.shortName}
          className="field"
          maxLength={SHORT_NAME_LIMIT}
          value={draft.shortName}
          readOnly={readOnly}
          onChange={(event) => {
            setShortEdited(true);
            change({ shortName: event.target.value });
          }}
        />
        <span className="text-meta text-ink-muted">
          Lowercase letters, digits and hyphens. Agents find it by this name.
        </span>
        {under('shortName')}
      </label>

      <label className="grid gap-1">
        <span className={LABEL}>What it is for</span>
        <input
          data-testid={PLAYBOOKS_TEST_IDS.purpose}
          className="field"
          maxLength={PURPOSE_LIMIT}
          value={draft.purpose}
          readOnly={readOnly}
          onChange={(event) => change({ purpose: event.target.value })}
        />
        <span className="text-meta text-ink-muted">
          One line. Agents choose a playbook from a list of these. {draft.purpose.length} /{' '}
          {PURPOSE_LIMIT}
        </span>
        {under('purpose')}
      </label>

      <label className="grid gap-1">
        <span className={LABEL}>Template</span>
        <select
          data-testid={PLAYBOOKS_TEST_IDS.template}
          className="field"
          value={draft.template ?? ''}
          disabled={readOnly}
          onChange={(event) => change({ template: event.target.value || null })}
        >
          <option value="">None: the agent picks one, or uses the default</option>
          {draft.template !== null && !known && (
            <option value={draft.template}>{current?.name ?? draft.template}</option>
          )}
          {options.map((option) => (
            <option key={option.ref} value={option.ref}>
              {option.label}
            </option>
          ))}
        </select>
        {warning !== null && (
          <span data-testid={PLAYBOOKS_TEST_IDS.templateWarning} className="text-meta text-warn">
            {warning}
          </span>
        )}
        {templateName !== null && (
          <span className="text-meta text-ink-muted">
            Decks are made on the latest published version of {templateName} when the agent runs the
            playbook.
          </span>
        )}
        {looks.kind === 'failed' && <span className="text-meta text-bad">{looks.message}</span>}
        {under('template')}
      </label>

      <label className="grid gap-1">
        <span className={LABEL}>Prompt</span>
        <span className="text-meta text-ink-muted">
          The steps an agent follows. Say where each piece of data comes from, e.g. "use the
          ShipLean MCP". Refer to inputs by their name.
        </span>
        <textarea
          aria-label="Prompt"
          data-testid={PLAYBOOKS_TEST_IDS.prompt}
          className="field min-h-64 font-mono"
          value={draft.prompt}
          readOnly={readOnly}
          onChange={(event) => change({ prompt: event.target.value })}
        />
        <span className={`text-meta ${over > 0 ? 'text-bad' : 'text-ink-muted'}`}>
          {over > 0
            ? `${count} / 50,000. Cut ${over.toLocaleString('en-US')} characters.`
            : `${count} / 50,000`}
        </span>
        {under('prompt')}
      </label>

      <InputsTable
        inputs={draft.inputs}
        readOnly={readOnly}
        onChange={(inputs) => change({ inputs })}
      />
      {under('inputs')}
    </form>
  );
}
