import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { duplicatePlaybook, playbookFailure } from '../api';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookEditorView, PlaybookVisibility } from '../types';
import { DeleteDialog } from './DeleteDialog';
import { VisibilitySwitch } from './VisibilitySwitch';

export type EditorHeaderProps = {
  view: PlaybookEditorView;
  onVisibilityChanged(visibility: PlaybookVisibility): void;
};

// The editor's title row: back link, the name, when it was last saved and by whom, the Private / Public switch and the ⋯ menu
// (Duplicate, Delete…). The switch and the menu are the owner's: someone else's public playbook (canEdit false) shows neither; Duplicate for
// them is on the read-only banner.
export function EditorHeader({ view, onVisibilityChanged }: EditorHeaderProps) {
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
        <h1 className="text-lg font-bold text-ink">{view.name}</h1>
        <span className="text-meta text-ink-muted">Saved · edited {view.lastEdit}</span>
        <span className="flex-1" />
        {view.canEdit && (
          <>
            <VisibilitySwitch
              playbookId={view.id}
              playbookName={view.name}
              visibility={view.visibility}
              onChanged={onVisibilityChanged}
            />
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
                </div>
              )}
            </div>
          </>
        )}
      </div>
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
