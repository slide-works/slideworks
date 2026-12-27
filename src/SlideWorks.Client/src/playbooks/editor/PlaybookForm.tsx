import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { UnsavedBar } from '../../components/unsaved/UnsavedBar';
import { useLooks } from '../../look/useLooks';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView, PlaybookWrite } from '../types';
import { VisibilityConfirmDialog } from '../pages/VisibilityConfirmDialog';
import { focusField } from './focusField';
import { MISSING_TEXT, problemsLine, problemsOf, type FieldKey } from './formProblems';
import { InputsTable } from './InputsTable';
import { PageOffer } from './PageOffer';
import { JoinedPanel } from './parts/JoinedPanel';
import { PartsEditor } from './parts/PartsEditor';
import {
  asPublic,
  draftPartsOf,
  hasOwnText,
  pageIdsOf,
  partsSignature,
  writeParts,
} from './parts/partsModel';
import { keepTyped, signature, type Draft } from './keepTyped';
import {
  NAME_LIMIT,
  PROMPT_STARTER,
  PURPOSE_LIMIT,
  SHORT_NAME_LIMIT,
  suggestShortName,
} from './promptStarter';
import { TemplateDialog } from './TemplateDialog';
import { TemplateField } from './TemplateField';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import { useHandedOver, type HandedOver } from './useHandedOver';
import { usePlaybookSave } from './usePlaybookSave';

export type PlaybookFormProps = {
  view: PlaybookEditorView;
  isNew: boolean;
  // Pages a share has made public since `view` was read.
  publicPages: ReadonlySet<string>;
  // Replaces the editor's `view`. A new playbook's form also navigates to /playbooks/{id} itself.
  onSaved(next: PlaybookEditorView): void;
  // Where the Save button is drawn: a slot in the title row. Left out, it is drawn over the form.
  actionsSlot?: HTMLElement | null;
  // Told whether the form holds changes that aren't saved.
  onDirty?(dirty: boolean): void;
  // Told whether a save is running.
  onSaving?(saving: boolean): void;
  // The leave guard's way past its question, for the move after a create. Left out, the screen has no guard.
  leave?(go: () => void): void;
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';
// A new playbook's prompt starts as the outline; a saved one's as it was saved.
const draftOf = (view: PlaybookEditorView, isNew: boolean): Draft => ({
  name: view.name,
  shortName: view.shortName,
  purpose: view.purpose,
  template: view.template?.ref ?? null,
  prompt: isNew && view.prompt === '' ? PROMPT_STARTER : view.prompt,
  parts: draftPartsOf(view),
  inputs: view.inputs,
});

// What a save would send, to tell whether there is anything to save.
const signatureOf = (draft: Draft) => signature({ ...draft, parts: writeParts(draft.parts) });

// The form: name, short name, purpose, template picker, the prompt and the inputs table; read-only when `view.canEdit` is
// false. A save with something missing sends nothing: it says what, marks the fields and focuses the first.
export function PlaybookForm(props: PlaybookFormProps) {
  const { view, isNew, publicPages, onSaved, actionsSlot, onDirty, onSaving } = props;
  const { leave = (go) => go() } = props;
  const readOnly = !view.canEdit;
  const formId = useId();
  const carried = useHandedOver<Draft>();
  const [draft, setDraft] = useState<Draft>(() => {
    const fresh = draftOf(view, isNew);
    return isNew || !carried?.sent ? fresh : keepTyped(fresh, carried.typed, carried.sent);
  });
  // What the last save was sent, until its answer arrives.
  const [sent, setSent] = useState<Draft | null>(null);
  const latest = useRef<HandedOver<Draft>>({ typed: draft, sent });
  useEffect(() => {
    latest.current = { typed: draft, sent };
  }, [draft, sent]);
  const [shortEdited, setShortEdited] = useState(!isNew);
  // True after a save that sent nothing, until everything it asked for is filled.
  const [tried, setTried] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const generalAlert = useRef<HTMLParagraphElement>(null);
  // The form follows `view` when the editor replaces it (after a save, or "Reload theirs").
  const [seen, setSeen] = useState(view);
  if (seen !== view) {
    setSeen(view);
    const fresh = draftOf(view, isNew);
    setDraft(sent === null ? fresh : keepTyped(fresh, draft, sent));
    setSent(null);
    setTried(false);
  }

  const {
    saving,
    failure,
    conflict,
    privatePages,
    save,
    clearFailure,
    saveOver,
    confirmPublic,
    cancelPublic,
    reloadTheirs,
  } = usePlaybookSave({
    view,
    isNew,
    onSaved,
    carried: () => latest.current,
    leave,
  });
  const looks = useLooks({ reloadOnFocus: true });

  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    const refused = failure?.field;
    if (refused && (refused in patch || (refused === 'prompt' && 'parts' in patch))) clearFailure();
  };
  const ownText = hasOwnText(draft.parts);
  const write = (): PlaybookWrite => ({
    name: draft.name,
    shortName: draft.shortName,
    purpose: draft.purpose,
    template: draft.template,
    prompt: ownText ? draft.prompt : '',
    inputs: draft.inputs,
    parts: writeParts(draft.parts),
  });
  // The own text may be empty only when a page is in the list (C3); a list with no part at all has nothing to run.
  const hasPage = pageIdsOf(draft.parts).length > 0;
  const promptOk = ownText ? hasPage || draft.prompt.trim() !== '' : hasPage;
  // The joined panel shows the saved playbook; it says so while the draft's parts or own text differ from it.
  const stale =
    partsSignature(draft.parts, draft.prompt) !== partsSignature(draftPartsOf(view), view.prompt);
  const problems = problemsOf({ ...draft, promptOk });
  const dirty = !readOnly && signatureOf(draft) !== signatureOf(draftOf(view, isNew));
  useEffect(() => onDirty?.(dirty), [dirty, onDirty]);
  useEffect(() => onSaving?.(saving), [saving, onSaving]);
  if (tried && problems.length === 0) setTried(false);
  const missing = (key: FieldKey) =>
    tried && problems.some((entry) => entry.key === key && entry.kind === 'missing');
  const invalid = (key: FieldKey) => missing(key) || failure?.field === key;

  // Save, Enter and "Save mine over it" all come through here.
  const attempt = (send: () => Promise<void>) => {
    if (readOnly || saving) return;
    if (problems.length === 0) {
      setSent(draft);
      void send();
      return;
    }
    flushSync(() => {
      setTried(true);
      clearFailure();
    });
    if (form.current) focusField(form.current, problems[0].key);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    attempt(() => save(write()));
  };

  // A refusal is focused where its message shows: the field it names, else the line at the top.
  useEffect(() => {
    if (failure === null || form.current === null) return;
    if (failure.field && focusField(form.current, failure.field as FieldKey)) return;
    generalAlert.current?.scrollIntoView({ block: 'center' });
    generalAlert.current?.focus({ preventScroll: true });
  }, [failure]);

  // The server's message goes under the field its refusal names; one about no field shows at the top.
  const fields = ['name', 'shortName', 'purpose', 'template', 'prompt', 'inputs'];
  const missingId = (field: FieldKey) => `playbook-${field}-missing`;
  const under = (field: FieldKey) => (
    <>
      {missing(field) && (
        <span id={missingId(field)} className="text-meta text-bad">
          {MISSING_TEXT}
        </span>
      )}
      {failure?.field === field && (
        <p role="alert" className="text-meta text-bad">
          {failure.message}
        </p>
      )}
    </>
  );
  const general = failure !== null && !fields.includes(failure.field ?? '');

  const offerPage =
    isNew && !readOnly && draft.template === null && !hasPage && draft.inputs.length === 0;
  // The untouched outline describes a whole deck, so a page doesn't start from it (C5).
  const ownPrompt = ownText && draft.prompt !== PROMPT_STARTER ? draft.prompt : '';

  // The title row's Save, and the same one in the bar below 1024 px.
  const saveButton = (className: string, testId?: string) => (
    <button
      type="submit"
      form={formId}
      data-testid={testId}
      className={className}
      disabled={saving}
    >
      {saving ? 'Saving…' : 'Save'}
    </button>
  );
  const actions =
    !readOnly &&
    saveButton(`${isNew || dirty ? 'btn-primary' : 'btn-ghost'} py-1.5`, PLAYBOOKS_TEST_IDS.save);

  return (
    <>
      {actionsSlot === undefined ? (
        <div className="mb-3 flex justify-end">{actions}</div>
      ) : (
        actionsSlot && createPortal(actions, actionsSlot)
      )}
      <form
        id={formId}
        ref={form}
        data-testid={PLAYBOOKS_TEST_IDS.form}
        aria-label={isNew ? 'New playbook' : view.name}
        className="panel grid grid-cols-1 gap-4 p-4"
        onSubmit={submit}
      >
        {offerPage && (
          <PageOffer
            prefill={{
              name: draft.name,
              shortName: draft.shortName,
              purpose: draft.purpose,
              text: ownPrompt,
            }}
          />
        )}

        {tried && problems.length > 0 && (
          <p
            role="alert"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.saveProblems}
            className="text-meta text-bad"
          >
            {problemsLine(problems)}
          </p>
        )}

        {general && (
          <p ref={generalAlert} tabIndex={-1} role="alert" className="text-meta text-bad">
            {failure.message}
          </p>
        )}

        {conflict !== null && (
          <div
            role="alert"
            aria-label="Changed while you were editing"
            data-testid={PLAYBOOKS_TEST_IDS.conflictCard}
            className="panel grid grid-cols-1 gap-2 p-3"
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
                onClick={() => {
                  setSent(null);
                  reloadTheirs();
                }}
              >
                Reload theirs
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={saving}
                onClick={() => attempt(() => saveOver(write()))}
              >
                Save mine over it
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <label className="grid grid-cols-1 gap-1">
            <span className={LABEL}>Name</span>
            <input
              data-testid={PLAYBOOKS_TEST_IDS.name}
              className="field"
              maxLength={NAME_LIMIT}
              value={draft.name}
              readOnly={readOnly}
              aria-invalid={invalid('name')}
              aria-label="Name"
              aria-describedby={missing('name') ? missingId('name') : undefined}
              onChange={(event) => {
                const name = event.target.value;
                change(shortEdited ? { name } : { name, shortName: suggestShortName(name) });
              }}
            />
            {under('name')}
          </label>

          <label className="grid grid-cols-1 gap-1">
            <span className={LABEL}>Short name</span>
            <input
              data-testid={PLAYBOOKS_TEST_IDS.shortName}
              className="field"
              maxLength={SHORT_NAME_LIMIT}
              value={draft.shortName}
              readOnly={readOnly}
              aria-invalid={invalid('shortName')}
              aria-label="Short name"
              aria-describedby={missing('shortName') ? missingId('shortName') : undefined}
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
        </div>

        <label className="grid grid-cols-1 gap-1">
          <span className={LABEL}>What it is for</span>
          <input
            data-testid={PLAYBOOKS_TEST_IDS.purpose}
            className="field"
            maxLength={PURPOSE_LIMIT}
            value={draft.purpose}
            readOnly={readOnly}
            aria-invalid={invalid('purpose')}
            aria-label="What it is for"
            aria-describedby={missing('purpose') ? missingId('purpose') : undefined}
            onChange={(event) => change({ purpose: event.target.value })}
          />
          <span className="text-meta text-ink-muted">
            One line. Agents choose a playbook from a list of these. {draft.purpose.length} /{' '}
            {PURPOSE_LIMIT}
          </span>
          {under('purpose')}
        </label>

        <TemplateField
          looks={looks}
          value={draft.template}
          saved={view.template}
          readOnly={readOnly}
          invalid={invalid('template')}
          error={under('template')}
          onChange={(template) => change({ template })}
          onBrowse={() => setBrowsing(true)}
        />

        <PartsEditor
          parts={asPublic(draft.parts, publicPages)}
          ownText={draft.prompt}
          readOnly={readOnly}
          playbookName={draft.name}
          ownTextError={under('prompt')}
          ownTextInvalid={invalid('prompt')}
          ownTextDescribedBy={missing('prompt') ? missingId('prompt') : undefined}
          onParts={(parts) => change({ parts })}
          onOwnText={(prompt) => change({ prompt })}
        />
        {!ownText && under('prompt')}
        {!isNew && <JoinedPanel playbookId={view.id} saved={view} stale={stale && !readOnly} />}

        <InputsTable
          inputs={draft.inputs}
          readOnly={readOnly}
          showMissing={tried}
          onChange={(inputs) => change({ inputs })}
        />
        {under('inputs')}

        <VisibilityConfirmDialog
          open={privatePages !== null}
          title={`Make "${draft.name}" public?`}
          lines={privatePages === null ? [] : [privatePages]}
          confirmLabel="Make both public"
          busy={saving}
          onConfirm={() => {
            setSent(draft);
            void confirmPublic(write());
          }}
          onCancel={cancelPublic}
        />
      </form>
      <UnsavedBar show={dirty} text="Unsaved changes">
        {saveButton('btn-primary')}
      </UnsavedBar>
      {browsing && looks.kind === 'loaded' && (
        <TemplateDialog
          looks={looks.looks}
          selected={draft.template}
          onUse={(template) => {
            change({ template });
            setBrowsing(false);
          }}
          onClose={() => setBrowsing(false)}
        />
      )}
    </>
  );
}
