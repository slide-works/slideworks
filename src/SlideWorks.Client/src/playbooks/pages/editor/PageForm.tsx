import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { UnsavedBar } from '../../../components/unsaved/UnsavedBar';
import { keepChanged } from '../../editor/keepTyped';
import { useHandedOver, type HandedOver } from '../../editor/useHandedOver';
import { PageFilesSection } from '../files/PageFilesSection';
import { PAGE_FILES_TEST_IDS } from '../files/testIds';
import { usePageFiles } from '../files/usePageFiles';
import { PreviewDialog } from '../preview/PreviewDialog';
import { PAGE_PREVIEW_TEST_IDS } from '../preview/testIds';
import type { PageEditorView, PageWrite } from '../types';
import {
  NAME_LIMIT,
  PURPOSE_LIMIT,
  SHORT_NAME_LIMIT,
  TEXT_LIMIT,
  suggestShortName,
} from './pageLimits';
import { prefillOf } from './prefill';
import { PAGE_EDITOR_TEST_IDS } from './testIds';
import { usePageSave } from './usePageSave';

export type PageFormProps = {
  view: PageEditorView;
  isNew: boolean;
  // Replaces the editor's `view`. A new page's form also navigates to /playbooks/pages/{id} itself.
  onSaved(next: PageEditorView): void;
  // The Name input, for the header's Rename.
  nameRef: RefObject<HTMLInputElement | null>;
  // Where Preview and Save are drawn: a slot in the title row. Left out, they are drawn over the form.
  actionsSlot?: HTMLElement | null;
  // Told whether the form holds changes that aren't saved.
  onDirty?(dirty: boolean): void;
  // Told whether a save or an upload is running.
  onBusy?(busy: boolean): void;
  // The leave guard's way past its question, for the move after a create. Left out, the screen has no guard.
  leave?(go: () => void): void;
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';

const draftOf = (view: PageEditorView): PageWrite => ({
  name: view.name,
  shortName: view.shortName,
  purpose: view.purpose,
  text: view.text,
});

const MISSING = 'Fill this in to save.';
const TEXT_FIELDS = ['name', 'shortName', 'purpose', 'text'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

// The form: name, short name, what it is for, the text and the files under it; read-only when `view.canEdit` is false. Save stays clickable
// while something is missing and then says which fields; the server refuses a text over the limit. The draft follows the page only when a different page or revision
// arrives (a save, or "Load their version"): a visibility change doesn't bump the revision and leaves the draft alone.
export function PageForm(props: PageFormProps) {
  const { view, isNew, onSaved, nameRef, actionsSlot, onDirty, onBusy, leave } = props;
  const readOnly = !view.canEdit;
  const formId = useId();
  const state: unknown = useLocation().state;
  // Read once, when the new page form opens.
  const [prefill] = useState(() => (isNew ? prefillOf(state) : null));
  const carried = useHandedOver<PageWrite>();
  const [draft, setDraft] = useState<PageWrite>(() => {
    const fresh = { ...draftOf(view), ...prefill };
    return carried?.sent ? keepChanged(fresh, carried.typed, carried.sent) : fresh;
  });
  // What the last save was sent, until its answer arrives.
  const [sent, setSent] = useState<PageWrite | null>(null);
  const latest = useRef<HandedOver<PageWrite>>({ typed: draft, sent });
  useEffect(() => {
    latest.current = { typed: draft, sent };
  }, [draft, sent]);
  const [shortEdited, setShortEdited] = useState(!isNew || Boolean(prefill?.shortName));
  // Set by the first Save with something missing; each field's sentence goes once it is filled.
  const [tried, setTried] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const shortNameRef = useRef<HTMLInputElement>(null);
  const purposeRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [seen, setSeen] = useState({ id: view.id, revision: view.revision });
  if (seen.id !== view.id || seen.revision !== view.revision) {
    setSeen({ id: view.id, revision: view.revision });
    const fresh = draftOf(view);
    setDraft(sent === null ? fresh : keepChanged(fresh, draft, sent));
    setSent(null);
    setTried(false);
  }
  const files = usePageFiles(view);

  const { saving, failure, conflict, save, saveOver, loadTheirs } = usePageSave({
    view,
    isNew,
    onSaved,
    carried: () => latest.current,
    leave,
  });

  const change = (patch: Partial<PageWrite>) => setDraft((current) => ({ ...current, ...patch }));
  const over = draft.text.length - TEXT_LIMIT;
  const empty = (field: TextField) => draft[field].trim() === '';
  const missing = (field: TextField) => tried && !readOnly && empty(field);
  const blankText = empty('text');
  // A new page is compared with the empty one, so a prefilled one is unsaved from the start. A file that was picked and
  // has not landed counts too.
  const unsaved =
    !readOnly &&
    (files.changed ||
      files.uploads.length > 0 ||
      TEXT_FIELDS.some((field) => draft[field] !== view[field]));
  useEffect(() => onDirty?.(unsaved), [unsaved, onDirty]);
  const busy = saving || files.busy;
  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  // Over the limit the save still goes to the server, which refuses with its own sentence (shown under the counter).
  // The files go only when they differ from what `against` holds: left out, the page keeps its own.
  const attempt = (write: (draft: PageWrite) => Promise<void>, against = view.files) => {
    if (readOnly || saving || files.busy) return;
    const first = TEXT_FIELDS.find(empty);
    if (first === undefined) {
      setTried(false);
      const changed = files.changed || files.differsFrom(against);
      setSent(draft);
      void write(changed ? { ...draft, files: files.ids } : draft);
      return;
    }
    setTried(true);
    const inputs = { name: nameRef, shortName: shortNameRef, purpose: purposeRef, text: textRef };
    inputs[first].current?.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    attempt(save);
  };

  // The server's message goes under the field its refusal names; one about no field shows at the top.
  const under = (field: TextField) => {
    const message = missing(field) ? MISSING : failure?.field === field ? failure.message : null;
    return message === null ? null : (
      <p role="alert" id={`page-${field}-error`} className="text-meta text-bad">
        {message}
      </p>
    );
  };
  const invalid = (field: TextField) =>
    missing(field)
      ? { 'aria-invalid': true, 'aria-describedby': `page-${field}-error` }
      : undefined;
  const general =
    failure !== null &&
    failure.field !== 'files' &&
    !(TEXT_FIELDS as readonly string[]).includes(failure.field ?? '');

  const addToText = (name: string) => {
    const box = textRef.current;
    if (box === null) return;
    const at = box.selectionStart === 0 ? box.value.length : box.selectionStart;
    const space = at > 0 && !/\s$/.test(box.value.slice(0, at)) ? ' ' : '';
    box.setRangeText(`${space}\`${name}\``, at, at, 'end');
    change({ text: box.value });
    box.focus();
  };

  // The title row's Save, and the same one in the bar below 1024 px.
  const saveButton = (className: string, testId?: string) => (
    <button
      type="submit"
      form={formId}
      data-testid={testId}
      className={className}
      disabled={saving || files.busy}
    >
      {saving ? 'Saving…' : 'Save'}
    </button>
  );
  const actions = (
    <>
      <button
        type="button"
        data-testid={PAGE_PREVIEW_TEST_IDS.open}
        className="btn-ghost py-1.5"
        disabled={blankText}
        aria-describedby={blankText ? 'page-preview-empty' : undefined}
        onClick={() => setPreviewing(true)}
      >
        Preview
      </button>
      {!readOnly && files.busy && (
        <span data-testid={PAGE_FILES_TEST_IDS.waiting} className="text-meta text-ink-muted">
          Waiting for the upload to finish
        </span>
      )}
      {!readOnly &&
        saveButton(
          `${isNew || unsaved ? 'btn-primary' : 'btn-ghost'} py-1.5`,
          PAGE_EDITOR_TEST_IDS.save,
        )}
    </>
  );

  return (
    <>
      {actionsSlot === undefined ? (
        <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
          {!files.busy && unsaved && (
            <span className="text-meta text-ink-muted">Unsaved changes</span>
          )}
          {actions}
        </div>
      ) : (
        actionsSlot && createPortal(actions, actionsSlot)
      )}
      <form
        id={formId}
        data-testid={PAGE_EDITOR_TEST_IDS.form}
        aria-label={isNew ? 'New page' : view.name}
        className="panel grid grid-cols-1 gap-4 p-4"
        onSubmit={submit}
      >
        {blankText && (
          <p
            id="page-preview-empty"
            data-testid={PAGE_PREVIEW_TEST_IDS.emptyHint}
            className="text-meta text-ink-muted"
          >
            Write some text first.
          </p>
        )}

        {prefill !== null && (
          <p data-testid={PAGE_EDITOR_TEST_IDS.broughtOver} className="panel px-3 py-2 text-meta">
            Brought over from the new playbook. Nothing is saved yet.
          </p>
        )}

        {general && (
          <p role="alert" className="text-meta text-bad">
            {failure.message}
          </p>
        )}

        {conflict !== null && (
          <div
            role="alert"
            aria-label="Changed while you were editing"
            data-testid={PAGE_EDITOR_TEST_IDS.conflictCard}
            className="panel grid grid-cols-1 gap-2 p-3"
          >
            <b className="text-ink">Changed while you were editing</b>
            <p className="text-meta text-ink-muted">{conflict.message}</p>
            <p className="text-meta text-ink-muted">Saved {conflict.fresh.lastEdit}.</p>
            <div className="flex gap-2">
              <button
                type="button"
                data-testid={PAGE_EDITOR_TEST_IDS.loadTheirs}
                className="btn-ghost"
                onClick={() => {
                  setSent(null);
                  loadTheirs();
                }}
              >
                Load their version
              </button>
              <button
                type="button"
                data-testid={PAGE_EDITOR_TEST_IDS.saveMine}
                className="btn-primary"
                disabled={saving || files.busy}
                onClick={() => attempt(saveOver, conflict.fresh.files)}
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
              ref={nameRef}
              data-testid={PAGE_EDITOR_TEST_IDS.name}
              {...invalid('name')}
              aria-label="Name"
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

          <label className="grid grid-cols-1 gap-1">
            <span className={LABEL}>Short name</span>
            <input
              ref={shortNameRef}
              data-testid={PAGE_EDITOR_TEST_IDS.shortName}
              {...invalid('shortName')}
              aria-label="Short name"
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
        </div>

        <label className="grid grid-cols-1 gap-1">
          <span className={LABEL}>What it is for</span>
          <input
            ref={purposeRef}
            data-testid={PAGE_EDITOR_TEST_IDS.purpose}
            {...invalid('purpose')}
            aria-label="What it is for"
            className="field"
            maxLength={PURPOSE_LIMIT}
            value={draft.purpose}
            readOnly={readOnly}
            onChange={(event) => change({ purpose: event.target.value })}
          />
          <span className="text-meta text-ink-muted">
            One line. People choose a page from a list of these. {draft.purpose.length} /{' '}
            {PURPOSE_LIMIT}
          </span>
          {under('purpose')}
        </label>

        <label className="grid grid-cols-1 gap-1">
          <span className={LABEL}>Text</span>
          <span className="text-meta text-ink-muted">
            The prompt an agent follows in a playbook, or when you try the page. Name inputs in
            bold, like **sprint**.
          </span>
          {/* The box is as high as its text: a hidden copy of the text in the same cell sets the height, from 12rem to 70%
              of the screen's, and past that the box scrolls. CSS only, so the page never shrinks under the caret. */}
          <span className="grid grid-cols-1">
            <span
              aria-hidden
              data-value={`${draft.text} `}
              className="field invisible block max-h-[70svh] min-h-48 overflow-hidden font-mono wrap-break-word whitespace-pre-wrap [grid-area:1/1] after:content-[attr(data-value)]"
            />
            <textarea
              ref={textRef}
              aria-label="Text"
              {...invalid('text')}
              data-testid={PAGE_EDITOR_TEST_IDS.text}
              className="field h-0 min-h-full resize-none font-mono [grid-area:1/1]"
              value={draft.text}
              readOnly={readOnly}
              onChange={(event) => change({ text: event.target.value })}
            />
          </span>
          <span
            data-testid={PAGE_EDITOR_TEST_IDS.counter}
            className={`text-meta ${over > 0 ? 'text-bad' : 'text-ink-muted'}`}
          >
            {draft.text.length.toLocaleString('en-US')} / 50,000
          </span>
          {under('text')}
        </label>

        {/* A save starts the file list again from what it was sent, so the files stay as they are until it lands. */}
        <fieldset disabled={saving} className="contents">
          <PageFilesSection
            view={view}
            draft={files}
            text={draft.text}
            onAddToText={addToText}
            error={failure?.field === 'files' ? failure.message : null}
            locked={saving}
          />
        </fieldset>
      </form>
      <UnsavedBar show={unsaved} text="Unsaved changes">
        {saveButton('btn-primary')}
      </UnsavedBar>
      {previewing && (
        <PreviewDialog
          page={isNew ? null : { id: view.id, shortName: view.shortName }}
          unsavedText={isNew || draft.text !== view.text ? draft.text : null}
          unsavedFiles={files.changed}
          onClose={() => setPreviewing(false)}
        />
      )}
    </>
  );
}
