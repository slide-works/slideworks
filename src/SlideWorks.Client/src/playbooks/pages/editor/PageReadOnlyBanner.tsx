import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { duplicatePage, getPage, pageFailure } from '../api';
import type { PageEditorView, PageUsedIn } from '../types';
import { useStillHere } from '../../useStillHere';
import { AddToPlaybookDialog } from './AddToPlaybookDialog';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

// Shown on a page the person can only view: who owns it, "Add to a playbook…" and Duplicate (a private copy the person
// owns).
export function PageReadOnlyBanner({
  view,
  onUsedInChanged,
}: {
  view: PageEditorView;
  // Where the page is used, re-read once it has been added to a playbook.
  onUsedInChanged(usedIn: PageUsedIn): void;
}) {
  const navigate = useNavigate();
  const here = useStillHere();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const duplicate = async () => {
    setBusy(true);
    setError(null);
    try {
      const copy = await duplicatePage(view.id);
      if (here.current) void navigate(`/playbooks/pages/${encodeURIComponent(copy.id)}`);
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
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          aria-haspopup="dialog"
          onClick={() => setAdding(true)}
        >
          Add to a playbook…
        </button>
        <button
          type="button"
          data-testid={PAGE_EDITOR_TEST_IDS.duplicateToMine}
          className="btn-ghost bg-panel"
          disabled={busy}
          onClick={duplicate}
        >
          Duplicate
        </button>
      </div>
      {adding && (
        <AddToPlaybookDialog
          pageId={view.id}
          usedIn={view.usedIn.yours.map((playbook) => playbook.id)}
          onAdded={() => {
            // The card beside the form only; the page was added either way.
            void getPage(view.id).then(
              (next) => onUsedInChanged(next.usedIn),
              () => {},
            );
          }}
          onClose={() => setAdding(false)}
        />
      )}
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
