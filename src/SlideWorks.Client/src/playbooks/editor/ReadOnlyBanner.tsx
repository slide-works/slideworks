import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { duplicatePlaybook, playbookFailure } from '../api';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookEditorView } from '../types';

export type ReadOnlyBannerProps = { view: PlaybookEditorView };

// Shown on someone else's public playbook: whose it is, what the reader may do, and Duplicate to my playbooks (a
// private copy they own, D8). Someone on its list with Can edit, and the readers of one that isn't public, get none.
export function ReadOnlyBanner({ view }: ReadOnlyBannerProps) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openToEveryone = view.canEdit && view.source === 'public';
  const shown = !view.isOwner && view.visibility === 'public' && (openToEveryone || !view.canEdit);

  const duplicate = async () => {
    setBusy(true);
    setError(null);
    try {
      const copy = await duplicatePlaybook(view.id);
      void navigate(`/playbooks/${copy.id}`);
    } catch (failure) {
      setError(playbookFailure(failure).message);
    } finally {
      setBusy(false);
    }
  };

  if (!shown) return null;

  return (
    <div data-testid={PLAYBOOK_EDITOR_TEST_IDS.readOnlyBanner} data-owner={view.owner}>
      <p className="text-meta text-ink">
        {openToEveryone
          ? `${view.owner} owns this playbook and lets everyone edit it. What you save is used the next time anyone runs it.`
          : `${view.owner} made this public. You can run it from your agent. To change it, make your own copy.`}
      </p>
      <button
        type="button"
        data-testid={PLAYBOOK_EDITOR_TEST_IDS.duplicateToMine}
        className="btn-primary"
        disabled={busy}
        onClick={duplicate}
      >
        Duplicate to my playbooks
      </button>
      {error !== null && (
        <p role="alert" className="text-meta text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
