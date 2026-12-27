import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useLeaveGuard } from '../../components/unsaved/useLeaveGuard';
import type { HandedOver } from '../editor/useHandedOver';
import { EditorLayout, NewTitleRow } from '../editor/EditorLayout';
import { getPage } from './api';
import { PageAboutCard } from './editor/PageAboutCard';
import { PageEditorHeader } from './editor/PageEditorHeader';
import { PageForm } from './editor/PageForm';
import { PageReadOnlyBanner } from './editor/PageReadOnlyBanner';
import { PageUsedInCard } from './editor/PageUsedInCard';
import type { PageShared } from './sharing/PageShare';
import { PAGES_TEST_IDS } from './testIds';
import type { PageEditorView, PageUsedIn, PageWrite } from './types';

// What `new` starts from: an empty, private page the person can edit.
const EMPTY: PageEditorView = {
  id: '',
  name: '',
  shortName: '',
  purpose: '',
  text: '',
  visibility: 'private',
  revision: 0,
  canEdit: true,
  owner: null,
  usedIn: { yours: [], others: 0 },
  created: '',
  lastEdit: '',
  url: '',
  server: '',
  files: [],
  source: 'yours',
  isOwner: true,
  through: null,
  shared: { people: 0, teams: 0 },
};

type Load = { kind: 'loading' } | { kind: 'loaded' } | { kind: 'failed' };

// /playbooks/pages/new and /playbooks/pages/:id. Keyed by the id so that moving from one page to another, or from the create
// form to the saved page, starts with fresh state.
export function PageEditor() {
  const { id } = useParams();
  return <LoadedEditor key={id ?? 'new'} id={id ?? null} />;
}

// Lays the parts out by the state table: new → form + about; own or Can edit → header, form, used in, about; Can view →
// header, banner, read-only form, used in, about.
function LoadedEditor({ id }: { id: string | null }) {
  const isNew = id === null;
  const [view, setView] = useState<PageEditorView>(EMPTY);
  const nameRef = useRef<HTMLInputElement>(null);
  // The title row's place for the form's buttons, whether there is anything to save, and whether a save or an upload is
  // running.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // Text typed while this page was being created arrives in the router's state, and is unsaved from the start: the form
  // that shows it only mounts once the page has loaded.
  const handed = useLocation().state as HandedOver<PageWrite> | null;
  const [dirty, setDirty] = useState(() => {
    const sent = handed?.sent;
    if (!sent) return false;
    return (Object.keys(sent) as (keyof PageWrite)[]).some(
      (key) => handed.typed[key] !== sent[key],
    );
  });
  const [busy, setBusy] = useState(false);
  const { dialog, leave } = useLeaveGuard({ unsaved: dirty, busy, what: 'page' });
  const [load, setLoad] = useState<Load>(isNew ? { kind: 'loaded' } : { kind: 'loading' });

  useEffect(() => {
    if (id === null) return;
    let live = true;
    void (async () => {
      try {
        const loaded = await getPage(id);
        if (!live) return;
        setView(loaded);
        setLoad({ kind: 'loaded' });
      } catch {
        if (live) setLoad({ kind: 'failed' });
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  // A sharing change replaces only what it changes. The form keeps its draft and the revision it was opened at, so a
  // save after someone else's edit meets the normal 409 conflict card.
  const refreshShared = (next: PageShared) => setView((current) => ({ ...current, ...next }));

  const refreshUsedIn = (usedIn: PageUsedIn) => setView((current) => ({ ...current, usedIn }));

  // The question can be asked in every state: typed text is already unsaved while the page loads.
  const withDialog = (content: ReactNode) => (
    <>
      {content}
      {dialog}
    </>
  );

  if (load.kind === 'loading')
    return withDialog(<div data-testid={PAGES_TEST_IDS.editorPage} aria-busy="true" />);
  if (load.kind === 'failed') {
    return withDialog(
      <div data-testid={PAGES_TEST_IDS.editorPage}>
        <p role="alert">That page could not be opened.</p>
      </div>,
    );
  }

  const actions = <span ref={setSlot} className="contents" />;
  return withDialog(
    <div data-testid={PAGES_TEST_IDS.editorPage} className="grid grid-cols-1 gap-4">
      {isNew ? (
        <NewTitleRow
          back={
            <Link to="/playbooks/pages" className="tap text-meta text-ink-muted">
              ← Pages
            </Link>
          }
          title="New page"
          actions={actions}
        />
      ) : (
        <PageEditorHeader
          view={view}
          dirty={dirty}
          actions={actions}
          onShared={refreshShared}
          onUsedInChanged={refreshUsedIn}
          leave={leave}
          onRename={() => {
            nameRef.current?.focus();
            nameRef.current?.select();
          }}
        />
      )}
      <EditorLayout
        cards={
          <>
            {!isNew && <PageUsedInCard view={view} />}
            <PageAboutCard view={view} />
          </>
        }
      >
        {!isNew && !view.canEdit && (
          <PageReadOnlyBanner view={view} onUsedInChanged={refreshUsedIn} />
        )}
        <PageForm
          view={view}
          isNew={isNew}
          onSaved={setView}
          nameRef={nameRef}
          actionsSlot={slot}
          onDirty={setDirty}
          onBusy={setBusy}
          leave={leave}
        />
      </EditorLayout>
    </div>,
  );
}
