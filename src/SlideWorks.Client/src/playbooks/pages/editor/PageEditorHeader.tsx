import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { duplicatePage, getPage, pageFailure } from '../api';
import { PageShare, type PageShared } from '../sharing/PageShare';
import type { PageEditorView, PageUsedIn } from '../types';
import { PageDeleteDialog } from './PageDeleteDialog';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

export type PageEditorHeaderProps = {
  view: PageEditorView;
  // Who can open the page, after the Share dialog saved.
  onShared(next: PageShared): void;
  // Where the page is used, re-read when Delete… is chosen or sharing changes; the editor replaces only `usedIn` with it.
  onUsedInChanged(usedIn: PageUsedIn): void;
  // Rename: the editor focuses and selects the Name input.
  onRename(): void;
};

// The editor's title row: back link, the name, when it was last saved and by whom, who can open it, and the ⋯ menu (Rename,
// Duplicate, Delete…). The menu is for those who can edit, and Delete for the owner; someone with Can view has Duplicate on
// the banner instead.
export function PageEditorHeader({
  view,
  onShared,
  onUsedInChanged,
  onRename,
}: PageEditorHeaderProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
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
      const copy = await duplicatePage(view.id);
      void navigate(`/playbooks/pages/${encodeURIComponent(copy.id)}`);
    } catch (failure) {
      setError(pageFailure(failure).message);
    } finally {
      setBusy(false);
    }
  };

  const startDelete = async () => {
    setMenuOpen(false);
    setError(null);
    try {
      onUsedInChanged((await getPage(view.id)).usedIn);
      setDeleting(true);
    } catch (failure) {
      setError(pageFailure(failure).message);
    }
  };

  return (
    <div data-testid={PAGE_EDITOR_TEST_IDS.header} onKeyDown={closeOnEscape}>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/playbooks/pages" className="text-meta text-ink-muted">
          ← Pages
        </Link>
        <h1 className="min-w-0 text-lg font-bold wrap-anywhere text-ink">{view.name}</h1>
        <span className="text-meta text-ink-muted">Saved · edited {view.lastEdit}</span>
        <PageShare view={view} onShared={onShared} onUsedInChanged={onUsedInChanged} />
        {view.canEdit && (
          <div ref={rootRef} className="relative">
            <button
              ref={toggleRef}
              type="button"
              className="btn-ghost"
              aria-label="More"
              data-testid={PAGE_EDITOR_TEST_IDS.more}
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
                  data-testid={PAGE_EDITOR_TEST_IDS.renameItem}
                  onClick={() => {
                    setMenuOpen(false);
                    onRename();
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  role="menuitem"
                  data-testid={PAGE_EDITOR_TEST_IDS.duplicateItem}
                  disabled={busy}
                  onClick={duplicate}
                >
                  Duplicate
                </button>
                {view.isOwner && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid={PAGE_EDITOR_TEST_IDS.deleteItem}
                    className="text-bad"
                    onClick={() => void startDelete()}
                  >
                    Delete…
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {error !== null && (
        <p role="alert" className="text-meta text-bad">
          {error}
        </p>
      )}
      <PageDeleteDialog
        view={view}
        open={deleting}
        onClose={({ deleted, error: refused }) => {
          setDeleting(false);
          setError(refused);
          if (deleted) void navigate('/playbooks/pages');
        }}
      />
    </div>
  );
}
