import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import type { ItemSharingView } from '../../api/types';
import { useLeaveGuard } from '../../components/unsaved/useLeaveGuard';
import { getPlaybook } from '../api';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView } from '../types';
import { AboutCard } from './AboutCard';
import { AgentCards } from './AgentCards';
import { EditorLayout, NewTitleRow } from './EditorLayout';
import { EditorHeader } from './EditorHeader';
import { signature, type Draft } from './keepTyped';
import { ownPageIdsOf } from './parts/partsModel';
import { PlaybookForm } from './PlaybookForm';
import { ReadOnlyBanner } from './ReadOnlyBanner';
import type { HandedOver } from './useHandedOver';

// What `new` starts from: an empty playbook the person can edit.
const EMPTY: PlaybookEditorView = {
  id: '',
  name: '',
  shortName: '',
  purpose: '',
  template: null,
  prompt: '',
  inputs: [],
  revision: 0,
  canEdit: true,
  owner: null,
  visibility: 'private',
  parts: [],
  created: '',
  lastEdit: '',
  url: '',
  source: 'yours',
  isOwner: true,
  everyoneCanEdit: false,
  through: null,
  shared: { people: 0, teams: 0 },
};

type Sharing = Pick<PlaybookEditorView, 'visibility' | 'everyoneCanEdit' | 'shared'>;

// What the header and the side card show of a saved share. Deleted teams aren't counted, as on the server.
const sharingOf = (saved: ItemSharingView): Sharing => ({
  visibility: saved.level,
  everyoneCanEdit: saved.everyone === 'write',
  shared: { people: saved.people.length, teams: saved.teams.filter((team) => !team.gone).length },
});

type Load = { kind: 'loading' } | { kind: 'loaded' } | { kind: 'failed' };

// /playbooks/:id, and /playbooks/new (the create form). Keyed by the id so that moving from one playbook to another, or from
// the create form to the saved playbook, starts with fresh state.
export function PlaybookEditor() {
  const { id = '' } = useParams();
  return <LoadedEditor key={id} id={id} />;
}

// Loads the playbook into `view`, then lays the parts out by the state table: new → form + about; editable → the form;
// view only → a read-only form, under the banner when it is public; a public one open to everyone's edits has the banner
// too. The sharing is kept beside `view` so that a share doesn't replace the view and reset the form's draft; what the
// last share saved is kept over any view a save returns. Each part is one file owned by one task.
function LoadedEditor({ id }: { id: string }) {
  const isNew = id === 'new';
  const [view, setView] = useState<PlaybookEditorView>(EMPTY);
  // What the last share saved, or null before any. It wins over the view's own sharing: a save that was already running
  // when the share finished returns a view with the older values, and must not bring them back.
  const [sharing, setSharing] = useState<Sharing | null>(null);
  // The owner's pages that a Public share made public, shown so on the part rows without replacing `view`.
  const [publicPages, setPublicPages] = useState<ReadonlySet<string>>(() => new Set());
  const [load, setLoad] = useState<Load>(isNew ? { kind: 'loaded' } : { kind: 'loading' });
  // The title row's place for the form's Save, whether there is anything to save, and whether a save is running.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // Text typed while this playbook was being created arrives in the router's state, and is unsaved from the start: the
  // form that shows it only mounts once the playbook has loaded.
  const handed = useLocation().state as HandedOver<Draft> | null;
  const [dirty, setDirty] = useState(
    () => !!handed?.sent && signature(handed.typed) !== signature(handed.sent),
  );
  const [saving, setSaving] = useState(false);
  const { dialog, leave } = useLeaveGuard({ unsaved: dirty, busy: saving, what: 'playbook' });
  // The first change brings the save bar, which can land on the field being typed in: the page moves it clear, by no
  // more than the bar's own height, so a long box doesn't jump. Here, so that the title row has changed too.
  useEffect(() => {
    const field = document.activeElement;
    if (!dirty || !field?.closest('form')) return;
    // What the bar takes, 0 while it isn't shown.
    const room = parseFloat(document.body.style.paddingBottom) || 0;
    // The scrolling element's height is the screen's, with or without a doctype.
    const screen = (document.scrollingElement ?? document.documentElement).clientHeight;
    const covered = field.getBoundingClientRect().bottom - (screen - room);
    if (covered > 0) window.scrollBy(0, Math.min(covered, room));
  }, [dirty]);

  useEffect(() => {
    if (isNew) return;
    let live = true;
    void (async () => {
      try {
        const loaded = await getPlaybook(id);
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
  }, [id, isNew]);

  // The question can be asked in every state: typed text is already unsaved while the playbook loads.
  const withDialog = (content: ReactNode) => (
    <>
      {content}
      {dialog}
    </>
  );

  if (load.kind === 'loading')
    return withDialog(<div data-testid={PLAYBOOKS_TEST_IDS.editor} aria-busy="true" />);
  if (load.kind === 'failed') {
    return withDialog(
      <div data-testid={PLAYBOOKS_TEST_IDS.editor}>
        <p role="alert">That playbook could not be opened.</p>
      </div>,
    );
  }

  const current = { ...view, ...sharing };
  const shareSaved = (saved: ItemSharingView) => {
    setSharing(sharingOf(saved));
    // A saved Public share means every page of the owner's in the saved playbook is public.
    if (saved.level === 'public')
      setPublicPages((made) => new Set([...made, ...ownPageIdsOf(view)]));
  };

  const actions = <span ref={setSlot} className="contents" />;
  return withDialog(
    <div data-testid={PLAYBOOKS_TEST_IDS.editor} className="grid grid-cols-1 gap-4">
      {isNew ? (
        <NewTitleRow
          back={
            <Link to="/playbooks" className="tap text-meta text-ink-muted">
              ← Playbooks
            </Link>
          }
          title="New playbook"
          actions={actions}
        />
      ) : (
        <EditorHeader
          view={current}
          dirty={dirty}
          actions={actions}
          onSharingSaved={shareSaved}
          leave={leave}
        />
      )}
      <EditorLayout
        cards={
          <>
            <AgentCards templateName={current.template?.name ?? null} />
            <AboutCard view={current} />
          </>
        }
      >
        {!isNew && <ReadOnlyBanner view={current} />}
        <PlaybookForm
          view={view}
          isNew={isNew}
          publicPages={publicPages}
          onSaved={setView}
          actionsSlot={slot}
          onDirty={setDirty}
          onSaving={setSaving}
          leave={leave}
        />
      </EditorLayout>
    </div>,
  );
}
