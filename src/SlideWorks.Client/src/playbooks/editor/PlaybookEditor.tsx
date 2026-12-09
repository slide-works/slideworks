import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getPlaybook, getPlaybookSharing } from '../api';
import { PlaybookShareDialog } from '../PlaybookShareDialog';
import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookEditorView, PlaybookSharingView } from '../types';
import { AboutCard } from './AboutCard';
import { EditorHeader } from './EditorHeader';
import { PlaybookForm } from './PlaybookForm';
import { ReadOnlyBanner } from './ReadOnlyBanner';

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
  sharing: 'private',
  sharedWith: 0,
  created: '',
  lastEdit: '',
  url: '',
};

type Load = { kind: 'loading' } | { kind: 'loaded' } | { kind: 'failed' };

// /playbooks/:id, and /playbooks/new (the create form). Keyed by the id so that moving from one playbook to another, or from
// the create form to the saved playbook, starts with fresh state.
export function PlaybookEditor() {
  const { id = '' } = useParams();
  return <LoadedEditor key={id} id={id} />;
}

// Loads the playbook into `view`, and its sharing into `sharing` only when the person can edit it, then lays the parts out by
// the state table: new → form + about; own → all parts; shared → banner + read-only form + header without the menu + about
// without sharing. Frozen: each part is one file owned by one task.
function LoadedEditor({ id }: { id: string }) {
  const isNew = id === 'new';
  const [view, setView] = useState<PlaybookEditorView>(EMPTY);
  const [sharing, setSharing] = useState<PlaybookSharingView | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [load, setLoad] = useState<Load>(isNew ? { kind: 'loaded' } : { kind: 'loading' });

  useEffect(() => {
    if (isNew) return;
    let live = true;
    void (async () => {
      try {
        const loaded = await getPlaybook(id);
        // A sharing call that fails leaves `sharing` null; the playbook that loaded still shows.
        const shared = loaded.canEdit ? await getPlaybookSharing(id).catch(() => null) : null;
        if (!live) return;
        setView(loaded);
        setSharing(shared);
        setLoad({ kind: 'loaded' });
      } catch {
        if (live) setLoad({ kind: 'failed' });
      }
    })();
    return () => {
      live = false;
    };
  }, [id, isNew]);

  if (load.kind === 'loading')
    return <div data-testid={PLAYBOOKS_TEST_IDS.editor} aria-busy="true" />;
  if (load.kind === 'failed') {
    return (
      <div data-testid={PLAYBOOKS_TEST_IDS.editor}>
        <p role="alert">That playbook could not be opened.</p>
      </div>
    );
  }

  return (
    <div data-testid={PLAYBOOKS_TEST_IDS.editor}>
      {!isNew && <EditorHeader view={view} onShare={() => setShareOpen(true)} />}
      {!isNew && !view.canEdit && <ReadOnlyBanner view={view} />}
      <PlaybookForm view={view} isNew={isNew} onSaved={setView} />
      <AboutCard view={view} sharing={sharing} />
      {view.canEdit && !isNew && (
        <PlaybookShareDialog
          playbookId={view.id}
          open={shareOpen}
          onClose={(changed) => {
            setShareOpen(false);
            if (changed !== null) setSharing(changed);
          }}
        />
      )}
    </div>
  );
}
