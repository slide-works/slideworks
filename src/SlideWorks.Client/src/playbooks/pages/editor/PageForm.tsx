import { useState, type FormEvent } from 'react';
import type { PageEditorView, PageVisibility, PageWrite } from '../types';
import {
  NAME_LIMIT,
  PURPOSE_LIMIT,
  SHORT_NAME_LIMIT,
  TEXT_LIMIT,
  suggestShortName,
} from './pageLimits';
import { PAGE_EDITOR_TEST_IDS } from './testIds';
import { usePageSave } from './usePageSave';

export type PageFormProps = {
  view: PageEditorView;
  isNew: boolean;
  // Replaces the editor's `view`. A new page's form also navigates to /playbooks/pages/{id} itself.
  onSaved(next: PageEditorView): void;
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';
const OPTION = 'flex items-start gap-2';

const draftOf = (view: PageEditorView): PageWrite => ({
  name: view.name,
  shortName: view.shortName,
  purpose: view.purpose,
  text: view.text,
});

// The form: name, short name, what it is for and the text; read-only when `view.canEdit` is false. A new page also chooses
// Private or Public here, and Save sends that choice. Save is held back until everything is filled; the server refuses a
// text over the limit. The draft follows the page only when a different page or revision arrives (a save, or "Load their
// version"): a visibility change doesn't bump the revision and leaves the draft alone.
export function PageForm({ view, isNew, onSaved }: PageFormProps) {
  const readOnly = !view.canEdit;
  const [draft, setDraft] = useState<PageWrite>(() => draftOf(view));
  const [visibility, setVisibility] = useState<PageVisibility>(view.visibility);
  const [shortEdited, setShortEdited] = useState(!isNew);
  const [seen, setSeen] = useState({ id: view.id, revision: view.revision });
  if (seen.id !== view.id || seen.revision !== view.revision) {
    setSeen({ id: view.id, revision: view.revision });
    setDraft(draftOf(view));
  }

  const { saving, failure, conflict, save, saveOver, loadTheirs } = usePageSave({
    view,
    isNew,
    onSaved,
  });

  const change = (patch: Partial<PageWrite>) => setDraft((current) => ({ ...current, ...patch }));
  const over = draft.text.length - TEXT_LIMIT;
  // Over the limit the save still goes to the server, which refuses with its own sentence (shown under the counter).
  const filled = Object.values(draft).every((value) => value.trim() !== '');
  const canSave = !readOnly && !saving && filled;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (canSave) void save(draft, visibility);
  };

  const audience = view.server !== '' ? view.server : window.location.host;

  // The server's message goes under the field its refusal names; one about no field shows at the top.
  const fields = ['name', 'shortName', 'purpose', 'text'];
  const under = (field: string) =>
    failure?.field === field ? (
      <p role="alert" className="text-meta text-bad">
        {failure.message}
      </p>
    ) : null;
  const general = failure !== null && !fields.includes(failure.field ?? '');

  return (
    <form
      data-testid={PAGE_EDITOR_TEST_IDS.form}
      aria-label={isNew ? 'New page' : view.name}
      className="grid gap-4"
      onSubmit={submit}
    >
      <div className="flex items-center gap-3">
        <h2 className="text-base font-bold text-ink">Page</h2>
        {!readOnly && (
          <button
            type="submit"
            data-testid={PAGE_EDITOR_TEST_IDS.save}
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
          data-testid={PAGE_EDITOR_TEST_IDS.conflictCard}
          className="panel grid gap-2 p-3"
        >
          <b className="text-ink">Changed while you were editing</b>
          <p className="text-meta text-ink-muted">{conflict.message}</p>
          <p className="text-meta text-ink-muted">Saved {conflict.fresh.lastEdit}.</p>
          <div className="flex gap-2">
            <button
              type="button"
              data-testid={PAGE_EDITOR_TEST_IDS.loadTheirs}
              className="btn-ghost"
              onClick={loadTheirs}
            >
              Load their version
            </button>
            <button
              type="button"
              data-testid={PAGE_EDITOR_TEST_IDS.saveMine}
              className="btn-primary"
              disabled={!canSave}
              onClick={() => void saveOver(draft)}
            >
              Save mine over it
            </button>
          </div>
        </div>
      )}

      <label className="grid gap-1">
        <span className={LABEL}>Name</span>
        <input
          data-testid={PAGE_EDITOR_TEST_IDS.name}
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
          data-testid={PAGE_EDITOR_TEST_IDS.shortName}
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
          data-testid={PAGE_EDITOR_TEST_IDS.purpose}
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

      {isNew && (
        <fieldset data-testid={PAGE_EDITOR_TEST_IDS.visibilitySwitch} className="grid gap-2">
          <legend className={LABEL}>Visibility</legend>
          <label className={OPTION}>
            <input
              type="radio"
              name="page-visibility"
              data-testid={PAGE_EDITOR_TEST_IDS.visibilityPrivate}
              checked={visibility === 'private'}
              disabled={saving}
              onChange={() => setVisibility('private')}
            />
            <span>
              <b className="text-ink">Private</b>
              <span className="block text-meta text-ink-muted">
                Only you. You can use it in your own playbooks.
              </span>
            </span>
          </label>
          <label className={OPTION}>
            <input
              type="radio"
              name="page-visibility"
              data-testid={PAGE_EDITOR_TEST_IDS.visibilityPublic}
              checked={visibility === 'public'}
              disabled={saving}
              onChange={() => setVisibility('public')}
            />
            <span>
              <b className="text-ink">Public</b>
              <span className="block text-meta text-ink-muted">
                Everyone signed in to {audience} can read it, use it in their playbooks and copy it.
                Only you can edit it.
              </span>
            </span>
          </label>
        </fieldset>
      )}

      <label className="grid gap-1">
        <span className={LABEL}>Text</span>
        <span className="text-meta text-ink-muted">
          The prompt text playbooks pull in. Name inputs in bold, like **sprint**.
        </span>
        <textarea
          aria-label="Text"
          data-testid={PAGE_EDITOR_TEST_IDS.text}
          className="field min-h-64 font-mono"
          value={draft.text}
          readOnly={readOnly}
          onChange={(event) => change({ text: event.target.value })}
        />
        <span
          data-testid={PAGE_EDITOR_TEST_IDS.counter}
          className={`text-meta ${over > 0 ? 'text-bad' : 'text-ink-muted'}`}
        >
          {draft.text.length.toLocaleString('en-US')} / 50,000
        </span>
        {under('text')}
      </label>
    </form>
  );
}
