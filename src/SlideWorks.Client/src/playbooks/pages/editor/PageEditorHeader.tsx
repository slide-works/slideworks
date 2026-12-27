import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MoreMenu } from '../../../components/MoreMenu';
import { askAgain, askToLeave } from '../../../components/unsaved/askToLeave';
import { useStillHere } from '../../useStillHere';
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
  // Whether the form holds changes that aren't saved.
  dirty?: boolean;
  // What ends the row: the form's Preview and Save.
  actions?: ReactNode;
  // The leave guard's way past its question, for the move after a delete. Left out, the screen has no guard.
  leave?(go: () => void): void;
};

// The editor's title row: back link, the name, when it was last saved and by whom, who can open it, and the ⋯ menu (Rename,
// Duplicate, Delete…). The menu is for those who can edit, and Delete for the owner; someone with Can view has Duplicate on
// the banner instead.
export function PageEditorHeader(props: PageEditorHeaderProps) {
  const { view, onShared, onUsedInChanged, onRename, dirty, actions } = props;
  const { leave = (go) => go() } = props;
  const navigate = useNavigate();
  const here = useStillHere();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const duplicate = async () => {
    // Asked first: a copy made before "Stay" would be left behind.
    if (!(await askToLeave())) return;
    setBusy(true);
    setError(null);
    try {
      const copy = await duplicatePage(view.id);
      if (here.current) void navigate(`/playbooks/pages/${encodeURIComponent(copy.id)}`);
    } catch (failure) {
      setError(pageFailure(failure).message);
      askAgain();
    } finally {
      setBusy(false);
    }
  };

  const startDelete = async () => {
    setError(null);
    try {
      onUsedInChanged((await getPage(view.id)).usedIn);
      setDeleting(true);
    } catch (failure) {
      setError(pageFailure(failure).message);
    }
  };

  return (
    <div data-testid={PAGE_EDITOR_TEST_IDS.header}>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/playbooks/pages" className="tap text-meta text-ink-muted">
          ← Pages
        </Link>
        <h1 className="min-w-0 max-md:flex-1 max-md:basis-32 text-lg font-bold wrap-anywhere text-ink">
          {view.name}
        </h1>
        <span className="text-meta text-ink-muted max-md:order-last">
          {dirty ? 'Unsaved changes' : `Saved · edited ${view.lastEdit}`}
        </span>
        <PageShare view={view} onShared={onShared} onUsedInChanged={onUsedInChanged}>
          {view.canEdit && (
            <MoreMenu
              testId={PAGE_EDITOR_TEST_IDS.more}
              items={[
                { label: 'Rename', testId: PAGE_EDITOR_TEST_IDS.renameItem, onSelect: onRename },
                {
                  label: 'Duplicate',
                  testId: PAGE_EDITOR_TEST_IDS.duplicateItem,
                  disabled: busy,
                  onSelect: () => void duplicate(),
                },
                ...(view.isOwner
                  ? [
                      {
                        label: 'Delete…',
                        testId: PAGE_EDITOR_TEST_IDS.deleteItem,
                        danger: true,
                        onSelect: () => void startDelete(),
                      },
                    ]
                  : []),
              ]}
            />
          )}
          {actions}
        </PageShare>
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
          if (deleted) leave(() => void navigate('/playbooks/pages'));
        }}
      />
    </div>
  );
}
