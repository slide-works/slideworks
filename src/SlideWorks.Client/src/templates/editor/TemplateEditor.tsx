import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
} from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { UnsavedBar } from '../../components/unsaved/UnsavedBar';
import { useLeaveGuard } from '../../components/unsaved/useLeaveGuard';
import { bundleUrl } from '../bundle';
import { TemplateShareDialog } from '../TemplateShareDialog';
import { TEMPLATES_TEST_IDS, editorTabButtonTestId } from '../testIds';
import type { EditorTab, TemplateChecklistRow, TemplateManifest, TemplateStatus } from '../types';
import { useTemplateDraft, type ChangeOutcome } from '../useTemplateDraft';
import { DiscardDraftDialog } from './DiscardDraftDialog';
import { EditorColumns } from './EditorColumns';
import { EditorPreview } from './EditorPreview';
import { PublishChecklist } from './PublishChecklist';
import { EDITOR_TABS, TAB_PARAM, panelId, tabOf, type EditorTabProps } from './tabProps';
import { BasicsTab } from './tabs/BasicsTab';
import { FontsTab } from './tabs/FontsTab';
import { LayoutsTab } from './tabs/LayoutsTab';
import { LogoArtTab } from './tabs/LogoArtTab';
import { PaletteTab } from './tabs/PaletteTab';

const PILL_TONE: Record<TemplateStatus, string> = {
  draft: 'pill-warn',
  published: 'pill-ok',
  archived: 'pill-neutral',
};

const TAB_CONTENT: { [T in EditorTab]: ComponentType<EditorTabProps> } = {
  basics: BasicsTab,
  fonts: FontsTab,
  'logo-art': LogoArtTab,
  palette: PaletteTab,
  layouts: LayoutsTab,
};

const TABS = EDITOR_TABS;
const OFFERED = TABS.map(({ tab }) => tab);

// The tab an arrow, Home or End key moves to from `from`: the arrows wrap round the ends.
function tabForKey(key: string, from: EditorTab): EditorTab | null {
  const at = OFFERED.indexOf(from);
  const last = OFFERED.length - 1;
  if (key === 'ArrowRight' || key === 'ArrowDown') return OFFERED[at === last ? 0 : at + 1];
  if (key === 'ArrowLeft' || key === 'ArrowUp') return OFFERED[at === 0 ? last : at - 1];
  if (key === 'Home') return OFFERED[0];
  if (key === 'End') return OFFERED[last];
  return null;
}

type CheckState = TemplateChecklistRow['state'];

// A tab's state is the worst of its checks; a tab with no check has nothing to fix.
function tabState(rows: TemplateChecklistRow[], tab: EditorTab): CheckState {
  const states = rows.filter((row) => row.tab === tab).map((row) => row.state);
  if (states.includes('fail')) return 'fail';
  return states.includes('todo') ? 'todo' : 'pass';
}

const DOT: Record<CheckState, { tone: string; words: string | undefined }> = {
  pass: { tone: 'bg-ok', words: undefined },
  fail: { tone: 'bg-bad', words: 'A check here failed' },
  todo: { tone: 'bg-warn', words: 'Something here is left to do' },
};

const tabId = (tab: EditorTab) => `template-editor-tab-${tab}`;

const STALE = 'Someone else changed this template. Reload to see their changes.';
const NOT_SAVED = 'Could not save. Your change is still here.';

// Why the last change did not save, for the alert under the header.
type Failure =
  | { kind: 'stale' }
  | { kind: 'retry' }
  // `holds`: the refused save also carried an earlier change that got no answer.
  | { kind: 'refused'; message: string; holds: boolean };

// /templates/:id/edit. Keyed by the template's id, so that moving to another template starts a
// new editor: a save still in flight for the old one can never put its state on the new one.
export function TemplateEditor() {
  const { id = '' } = useParams();
  return <OpenEditor key={id} id={id} />;
}

// The editor's frame. It holds the one useTemplateDraft, the tab list and the open tab (the `tab`
// search parameter; `basics` without one), and hands every tab and the publish checklist the same
// EditorTabProps. The tab bar is the ARIA tabs pattern: only the open tab is in the Tab order, and
// Left, Right, Up, Down, Home and End move to a tab and open it.
function OpenEditor({ id }: { id: string }) {
  const [search, setSearch] = useSearchParams();
  const { load, saving, saveError, change, reload, discard } = useTemplateDraft(id);
  const [discarding, setDiscarding] = useState(false);
  // Goes up on a discard, so that a tab holding what was typed starts again from the draft.
  const [discards, setDiscards] = useState(0);
  // Where the checklist puts its Publish button.
  const [publishSlot, setPublishSlot] = useState<HTMLDivElement | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // The open tab still shows a typed value the server refused.
  const [held, setHeld] = useState(false);
  const wasHeld = useRef(false);
  // The open tab has typed text that has not been sent.
  const [typing, setTyping] = useState(false);
  // What the preview shows ahead of the server, until each save is read back.
  const [optimistic, setOptimistic] = useState<Partial<TemplateManifest>>({});
  const [sharing, setSharing] = useState(false);
  const stale = useRef(false);
  // A change that failed with no answer from the server: sent again under the next change.
  const failed = useRef<Partial<TemplateManifest> | null>(null);
  const counter = useRef(0);
  const newest = useRef<Partial<Record<string, number>>>({});
  const shareButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const open = tabOf(search, OFFERED);
  const Tab = TAB_CONTENT[open];
  const loaded = load.kind === 'loaded' ? load.draft : null;

  // Every tab saves through this. After a stale revision nothing more is sent until Reload.
  const save = useCallback(
    async (asked: Partial<TemplateManifest>): Promise<ChangeOutcome> => {
      if (stale.current) return { ok: false, code: 'stale_revision', message: STALE };
      const patch = failed.current === null ? asked : { ...failed.current, ...asked };
      // Retry sends the newest of what has no answer, not what failed first.
      if (failed.current !== null) failed.current = patch;
      counter.current += 1;
      const mine = counter.current;
      const keys = Object.keys(patch);
      for (const key of keys) newest.current[key] = mine;
      if (failed.current === null) setFailure(null);
      setOptimistic((current) => ({ ...current, ...patch }));
      const forget = (all: boolean) =>
        setOptimistic((current) => {
          const next: Record<string, unknown> = { ...current };
          for (const key of keys) if (all || newest.current[key] === mine) delete next[key];
          return next as Partial<TemplateManifest>;
        });
      const outcome = await change(patch);
      if (outcome.ok) {
        // A change made inside the same round trip was built without the failed patch: when this
        // save did not carry all of it, it and its alert stay until a save does.
        if (failed.current === null || Object.keys(failed.current).every((k) => keys.includes(k))) {
          failed.current = null;
          setFailure(null);
        }
        forget(false);
      } else if (outcome.code === 'stale_revision') {
        failed.current = null;
        stale.current = true;
        setFailure({ kind: 'stale' });
        forget(true);
      } else if (outcome.code === null) {
        failed.current = patch;
        setFailure({ kind: 'retry' });
      } else {
        failed.current = null;
        const holds = keys.some((key) => !(key in asked));
        setFailure({ kind: 'refused', message: outcome.message, holds });
        forget(false);
      }
      return outcome;
    },
    [change],
  );

  // A refusal of a value that is no longer typed has nothing left to say.
  const dropRefusal = useCallback(
    () => setFailure((current) => (current?.kind === 'refused' && !current.holds ? null : current)),
    [],
  );

  // Once the value is back at the saved one, the same goes for its refusal.
  const hold = useCallback(
    (next: boolean) => {
      if (wasHeld.current && !next) dropRefusal();
      wasHeld.current = next;
      setHeld(next);
    },
    [dropRefusal],
  );

  const reloadAfterStale = async () => {
    await reload();
    stale.current = false;
    setFailure(null);
  };

  const discardDraft = async () => {
    await discard();
    failed.current = null;
    stale.current = false;
    setFailure(null);
    setOptimistic({});
    setDiscards((count) => count + 1);
    setDiscarding(false);
  };

  // After the dialog has closed: while it is open, nothing outside it takes focus.
  useEffect(() => {
    if (discards > 0) heading.current?.focus();
  }, [discards]);

  const preview = useMemo(
    () => loaded && { ...loaded, manifest: { ...loaded.manifest, ...optimistic } },
    [loaded, optimistic],
  );

  // A refused tick, chip or shape is drawn back as it was saved, so only typed text holds Publish.
  const unsaved = held || (failure !== null && (failure.kind !== 'refused' || failure.holds));
  const { dialog } = useLeaveGuard({ unsaved: typing || unsaved, busy: saving, what: 'template' });

  const show = (tab: EditorTab) =>
    setSearch(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(TAB_PARAM, tab);
        return next;
      },
      { replace: true },
    );

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, from: EditorTab) => {
    // Alt+Left is the browser's Back: a key with a modifier is not ours.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = tabForKey(event.key, from);
    if (next === null) return;
    event.preventDefault();
    show(next);
    document.getElementById(tabId(next))?.focus();
  };

  if (load.kind === 'loading')
    return (
      <section data-testid={TEMPLATES_TEST_IDS.editor}>
        <p role="status" className="text-meta text-ink-muted">
          Loading the template…
        </p>
      </section>
    );

  if (load.kind === 'failed')
    return (
      <section data-testid={TEMPLATES_TEST_IDS.editor} className="grid justify-items-start gap-3">
        <p
          role="alert"
          data-testid={TEMPLATES_TEST_IDS.editorError}
          className="panel px-4 py-3 text-meta text-bad"
        >
          {load.notFound ? 'This template is not here, or it is not yours.' : load.message}
        </p>
        <Link to="/templates" className="btn-ghost no-underline">
          Back to your templates
        </Link>
      </section>
    );

  const draft = loaded;
  if (draft === null || preview === null) return null;
  const props = { draft, change: save, reload, saving };
  const alert =
    failure?.kind === 'stale'
      ? STALE
      : failure?.kind === 'retry'
        ? NOT_SAVED
        : (failure?.message ?? (saveError?.code === null ? saveError.message : null));
  const state = saving
    ? 'Saving…'
    : alert !== null || held
      ? 'Not saved'
      : typing
        ? 'Not saved yet'
        : 'Saved';
  // A save that failed or went stale. Below 1024 px the bar at the foot of the screen says it, and the panel under
  // the header is left out, so that it is announced once.
  const saveFailed = alert !== null && failure?.kind !== 'refused';
  // Its button, drawn by the header's panel and by the bar.
  const wayOut =
    failure?.kind === 'stale' ? (
      <button
        type="button"
        className="btn-ghost"
        disabled={saving}
        onClick={() => void reloadAfterStale()}
      >
        Reload
      </button>
    ) : failure?.kind === 'retry' ? (
      <button
        type="button"
        className="btn-ghost"
        disabled={saving}
        onClick={() => void save({ ...failed.current })}
      >
        Retry
      </button>
    ) : null;

  return (
    <section data-testid={TEMPLATES_TEST_IDS.editor} className="grid gap-5">
      <header className="flex flex-wrap items-center gap-3">
        <h1
          ref={heading}
          tabIndex={-1}
          className="min-w-0 text-lg font-bold tracking-tight wrap-anywhere text-ink"
        >
          {draft.name}
        </h1>
        <span data-testid="template-editor-status" className={`pill ${PILL_TONE[draft.status]}`}>
          {draft.status === 'draft'
            ? 'Draft'
            : draft.status === 'archived'
              ? 'Archived'
              : `Published · v${draft.version}`}
        </span>
        <output data-testid="template-editor-save-state" className="text-meta text-ink-muted">
          {state}
        </output>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <a href={bundleUrl(id)} download className="btn-ghost no-underline">
            Download bundle
          </a>
          <button
            ref={shareButton}
            type="button"
            className="btn-ghost"
            data-testid="template-editor-share"
            onClick={() => setSharing(true)}
          >
            Share
          </button>
          <div ref={setPublishSlot} className="contents" />
        </div>
      </header>

      {alert !== null && (
        <div
          role="alert"
          data-testid={TEMPLATES_TEST_IDS.editorSaveError}
          className={`panel flex flex-wrap items-center gap-3 px-4 py-3 text-meta text-bad ${saveFailed ? 'max-lg:hidden' : ''}`}
        >
          <p>{alert}</p>
          {wayOut}
        </div>
      )}

      {draft.draftWaiting && (
        <div
          data-testid="template-editor-draft-banner"
          className="flex flex-wrap items-center gap-3 rounded-panel border border-warn bg-warn-soft px-4 py-3 text-meta text-ink"
        >
          <p className="min-w-0">
            <strong>Draft of version {draft.version + 1}.</strong>{' '}
            {draft.decksOnVersion === 0
              ? `Version ${draft.version} stays in use until you publish.`
              : draft.decksOnVersion === 1
                ? `1 deck is on version ${draft.version} and stays there until it is updated.`
                : `${draft.decksOnVersion} decks are on version ${draft.version} and stay there until each is updated.`}
          </p>
          <button
            type="button"
            aria-haspopup="dialog"
            className="btn-ghost ml-auto bg-panel"
            onClick={() => setDiscarding(true)}
          >
            Discard draft
          </button>
        </div>
      )}

      <EditorColumns
        tabs={
          <div className="grid min-w-0 gap-2">
            <div
              role="tablist"
              aria-label={`Sections of ${draft.name}`}
              data-testid={TEMPLATES_TEST_IDS.editorTabs}
              className="flex flex-wrap gap-1 lg:flex-col"
            >
              {TABS.map(({ tab, label }) => {
                const state = tabState(draft.checklist, tab);
                return (
                  <button
                    key={tab}
                    type="button"
                    title={DOT[state].words}
                    aria-describedby={state === 'pass' ? undefined : `${tabId(tab)}-state`}
                    role="tab"
                    id={tabId(tab)}
                    aria-selected={tab === open}
                    aria-controls={tab === open ? panelId(tab) : undefined}
                    tabIndex={tab === open ? 0 : -1}
                    onKeyDown={(event) => onTabKey(event, tab)}
                    data-testid={editorTabButtonTestId(tab)}
                    className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-left text-meta font-medium ${
                      tab === open
                        ? 'border-edge bg-panel font-semibold text-ink'
                        : 'border-transparent text-ink-muted hover:text-ink'
                    }`}
                    onClick={() => show(tab)}
                  >
                    {/* The dot says which tab has a check to fix; the title says it in words. */}
                    <span
                      aria-hidden
                      data-testid="template-editor-tab-dot"
                      data-state={state}
                      className={`size-2 shrink-0 rounded-full ${DOT[state].tone}`}
                    />
                    {label}
                  </button>
                );
              })}
            </div>
            {/* What the dots' colours say, for screen readers, and for phones, which never show a title. */}
            <p className="sr-only max-md:not-sr-only max-md:text-meta max-md:text-ink-muted">
              {TABS.map(({ tab, label }) => {
                const state = tabState(draft.checklist, tab);
                return state === 'pass' ? null : (
                  <span
                    key={tab}
                    id={`${tabId(tab)}-state`}
                    data-testid="template-editor-tab-words"
                  >
                    {label}: {state === 'fail' ? 'failed' : 'to do'}.{' '}
                  </span>
                );
              })}
            </p>
          </div>
        }
        panel={
          <div
            role="tabpanel"
            id={panelId(open)}
            aria-labelledby={tabId(open)}
            tabIndex={0}
            data-testid={TEMPLATES_TEST_IDS.editorPanel}
          >
            <Tab
              key={discards}
              {...props}
              hold={hold}
              dropRefusal={dropRefusal}
              typing={setTyping}
            />
          </div>
        }
        preview={<EditorPreview draft={preview} saved={draft} />}
        checklist={<PublishChecklist {...props} headerSlot={publishSlot} unsaved={unsaved} />}
      />

      {/* Keyed by tone: a new element is announced for certain, and moves the box in use clear of its new height. */}
      <UnsavedBar
        key={saveFailed ? 'failed' : 'typing'}
        show={saveFailed || typing}
        tone={saveFailed ? 'bad' : 'plain'}
        text={saveFailed ? (alert ?? '') : 'Not saved yet'}
      >
        {saveFailed ? wayOut : null}
      </UnsavedBar>

      {dialog}

      {discarding && (
        <DiscardDraftDialog
          version={draft.version}
          onCancel={() => setDiscarding(false)}
          onDiscard={discardDraft}
        />
      )}

      {sharing && (
        <TemplateShareDialog
          templateId={id}
          name={draft.name}
          onClose={() => {
            setSharing(false);
            shareButton.current?.focus();
          }}
        />
      )}
    </section>
  );
}
