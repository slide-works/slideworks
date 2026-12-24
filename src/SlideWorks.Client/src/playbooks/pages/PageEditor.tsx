import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getPage } from './api';
import { PageAboutCard } from './editor/PageAboutCard';
import { PageEditorHeader } from './editor/PageEditorHeader';
import { PageForm } from './editor/PageForm';
import { PageReadOnlyBanner } from './editor/PageReadOnlyBanner';
import { PageUsedInCard } from './editor/PageUsedInCard';
import { PageVisibilitySwitch } from './editor/PageVisibilitySwitch';
import { PAGES_TEST_IDS } from './testIds';
import type { PageEditorView, PageUsedIn } from './types';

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

// Lays the parts out by the state table: new → form + about; own → header, switch, form, used in, about; someone else's
// public page → banner, read-only form, used in, about.
function LoadedEditor({ id }: { id: string | null }) {
  const isNew = id === null;
  const [view, setView] = useState<PageEditorView>(EMPTY);
  const nameRef = useRef<HTMLInputElement>(null);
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

  // A visibility change refreshes only what it changes. The form keeps its draft and the revision it was opened at, so a
  // save after someone else's edit meets the normal 409 conflict card.
  const refreshVisibility = (next: PageEditorView) =>
    setView((current) => ({ ...current, visibility: next.visibility, usedIn: next.usedIn }));

  const refreshUsedIn = (usedIn: PageUsedIn) => setView((current) => ({ ...current, usedIn }));

  if (load.kind === 'loading')
    return <div data-testid={PAGES_TEST_IDS.editorPage} aria-busy="true" />;
  if (load.kind === 'failed') {
    return (
      <div data-testid={PAGES_TEST_IDS.editorPage}>
        <p role="alert">That page could not be opened.</p>
      </div>
    );
  }

  return (
    <div data-testid={PAGES_TEST_IDS.editorPage}>
      {!isNew && (
        <PageEditorHeader
          view={view}
          onUsedInChanged={refreshUsedIn}
          onRename={() => {
            nameRef.current?.focus();
            nameRef.current?.select();
          }}
        />
      )}
      {!isNew && !view.canEdit && <PageReadOnlyBanner view={view} />}
      {!isNew && view.canEdit && (
        <PageVisibilitySwitch
          view={view}
          onChanged={refreshVisibility}
          onUsedInChanged={refreshUsedIn}
        />
      )}
      <PageForm view={view} isNew={isNew} onSaved={setView} nameRef={nameRef} />
      {!isNew && <PageUsedInCard view={view} />}
      <PageAboutCard view={view} />
    </div>
  );
}
