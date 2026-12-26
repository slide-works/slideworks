import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { duplicatePage, pageFailure } from '../api';
import type { PageEditorView } from '../types';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

// Shown on a page the person can only view: who owns it, and Duplicate (a private copy the person owns).
export function PageReadOnlyBanner({ view }: { view: PageEditorView }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const duplicate = async () => {
    setBusy(true);
    setError(null);
    try {
      const copy = await duplicatePage(view.id);
      void navigate(`/playbooks/pages/${encodeURIComponent(copy.id)}`);
    } catch (failure) {
      setError(pageFailure(failure).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid={PAGE_EDITOR_TEST_IDS.readOnlyBanner}
      data-owner={view.owner}
      className="grid justify-items-start gap-2 rounded-panel border border-accent/30 bg-accent-soft p-3"
    >
      <p className="text-meta text-ink">
        {view.owner}{' '}
        {view.visibility === 'named' ? 'shared this page with you' : 'made this page public'}. You
        can read it and use it in your playbooks. To change it, make your own copy.
      </p>
      <button
        type="button"
        data-testid={PAGE_EDITOR_TEST_IDS.duplicateToMine}
        className="btn-primary"
        disabled={busy}
        onClick={duplicate}
      >
        Duplicate
      </button>
      {view.files.length > 0 && (
        <p className="text-meta text-ink-muted">Your copy includes the files.</p>
      )}
      {error !== null && (
        <p role="alert" className="text-meta text-bad">
          {error}
        </p>
      )}
    </div>
  );
}
