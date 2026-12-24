import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { duplicatePlaybook, playbookFailure } from '../api';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookEditorView } from '../types';

export type ReadOnlyBannerProps = { view: PlaybookEditorView };

// Shown on someone else's public playbook: whose it is, and Duplicate to my playbooks (a private copy they own, D8).
export function ReadOnlyBanner({ view }: ReadOnlyBannerProps) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <div data-testid={PLAYBOOK_EDITOR_TEST_IDS.readOnlyBanner} data-owner={view.owner}>
      <p className="text-meta text-ink">
        {view.owner} made this public. You can run it from your agent. To change it, make your own
        copy.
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
