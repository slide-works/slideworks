import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ItemSharingView } from '../../api/types';
import { shareLabel } from '../../components/sharing/shareLabel';
import { duplicatePlaybook, playbookFailure } from '../api';
import { PlaybookShareDialog } from '../sharing/PlaybookShareDialog';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookEditorView } from '../types';
import { DeleteDialog } from './DeleteDialog';

export type EditorHeaderProps = {
  view: PlaybookEditorView;
  onSharingSaved(sharing: ItemSharingView): void;
};

// The editor's title row: back link, the name, when it was last saved and by whom, who it is shared with, Share and the
// ⋯ menu. Share and Delete are the owner's; anyone who can see it can Duplicate. Others are told how it is theirs.
export function EditorHeader({ view, onSharingSaved }: EditorHeaderProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [menuOpen]);

  const closeOnEscape = (event: KeyboardEvent) => {
    if (menuOpen && event.key === 'Escape') {
      event.preventDefault();
      setMenuOpen(false);
      toggleRef.current?.focus();
    }
  };

  const duplicate = async () => {
    setMenuOpen(false);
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
    <div data-testid={PLAYBOOK_EDITOR_TEST_IDS.editorHeader} onKeyDown={closeOnEscape}>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/playbooks" className="text-meta text-ink-muted">
          ← Playbooks
        </Link>
        <h1 className="min-w-0 text-lg font-bold wrap-anywhere text-ink">{view.name}</h1>
        <span className="text-meta text-ink-muted">Saved · edited {view.lastEdit}</span>
        <SharingPills view={view} />
        <span className="flex-1" />
        {view.isOwner && (
          <button
            type="button"
            className="btn-ghost"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.share}
            aria-haspopup="dialog"
            onClick={() => setSharing(true)}
          >
            Share
          </button>
        )}
        <div ref={rootRef} className="relative">
          <button
            ref={toggleRef}
            type="button"
            className="btn-ghost"
            aria-label="More"
            data-testid={PLAYBOOK_EDITOR_TEST_IDS.more}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            ⋯
          </button>
          {menuOpen && (
            <div role="menu" className="absolute right-0 z-10 grid min-w-40 gap-1 p-1">
              <button
                type="button"
                role="menuitem"
                data-testid={PLAYBOOK_EDITOR_TEST_IDS.duplicateItem}
                disabled={busy}
                onClick={duplicate}
              >
                Duplicate
              </button>
              {view.isOwner && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={PLAYBOOK_EDITOR_TEST_IDS.deleteItem}
                  className="text-bad"
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleting(true);
                  }}
                >
                  Delete…
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      {sharing && (
        <PlaybookShareDialog
          playbookId={view.id}
          playbookName={view.name}
          onClose={() => setSharing(false)}
          onSaved={onSharingSaved}
        />
      )}
      {error !== null && (
        <p role="alert" className="text-meta text-bad">
          {error}
        </p>
      )}
      <DeleteDialog
        view={view}
        open={deleting}
        onClose={(deleted) => {
          setDeleting(false);
          if (deleted) void navigate('/playbooks');
        }}
      />
    </div>
  );
}

const PILL = 'rounded-full border border-edge px-2 py-0.5 text-xs text-ink-muted';

// The owner sees who can open it. Anyone else sees the team it reaches them through, or how it is open to them, and what
// they may do.
function SharingPills({ view }: { view: PlaybookEditorView }) {
  const label =
    !view.isOwner && view.through !== null
      ? `Through ${view.through}`
      : shareLabel({
          level: view.visibility,
          shared: view.shared,
          everyoneCanEdit: view.isOwner && view.everyoneCanEdit,
        });
  return (
    <>
      <span data-testid={PLAYBOOK_EDITOR_TEST_IDS.sharingPill} className={PILL}>
        {label}
      </span>
      {!view.isOwner && (
        <span data-testid={PLAYBOOK_EDITOR_TEST_IDS.accessPill} className={PILL}>
          {view.canEdit ? 'Can edit' : 'Can view'}
        </span>
      )}
    </>
  );
}
