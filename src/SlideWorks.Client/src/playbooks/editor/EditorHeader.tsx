import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ItemSharingView } from '../../api/types';
import { MoreMenu } from '../../components/MoreMenu';
import { shareLabel } from '../../components/sharing/shareLabel';
import { askAgain, askToLeave } from '../../components/unsaved/askToLeave';
import { duplicatePlaybook, playbookFailure } from '../api';
import { PlaybookShareDialog } from '../sharing/PlaybookShareDialog';
import { useStillHere } from '../useStillHere';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookEditorView } from '../types';
import { DeleteDialog } from './DeleteDialog';

export type EditorHeaderProps = {
  view: PlaybookEditorView;
  onSharingSaved(sharing: ItemSharingView): void;
  // Whether the form holds changes that aren't saved.
  dirty?: boolean;
  // What ends the row: the form's Save.
  actions?: ReactNode;
  // The leave guard's way past its question, for the move after a delete. Left out, the screen has no guard.
  leave?(go: () => void): void;
};

// The editor's title row: back link, the name, when it was last saved and by whom, who it is shared with, Share and the
// ⋯ menu. Share and Delete are the owner's; anyone who can see it can Duplicate. Others are told how it is theirs.
export function EditorHeader(props: EditorHeaderProps) {
  const { view, onSharingSaved, dirty, actions, leave = (go) => go() } = props;
  const navigate = useNavigate();
  const here = useStillHere();
  const [deleting, setDeleting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const duplicate = async () => {
    // Asked first: a copy made before "Stay" would be left behind.
    if (!(await askToLeave())) return;
    setBusy(true);
    setError(null);
    try {
      const copy = await duplicatePlaybook(view.id);
      if (here.current) void navigate(`/playbooks/${copy.id}`);
    } catch (failure) {
      setError(playbookFailure(failure).message);
      askAgain();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid={PLAYBOOK_EDITOR_TEST_IDS.editorHeader}>
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/playbooks" className="tap text-meta text-ink-muted">
          ← Playbooks
        </Link>
        <h1 className="min-w-0 max-md:flex-1 max-md:basis-32 text-lg font-bold wrap-anywhere text-ink">
          {view.name}
        </h1>
        <span className="text-meta text-ink-muted max-md:order-last">
          {dirty ? 'Unsaved changes' : `Saved · edited ${view.lastEdit}`}
        </span>
        <div className="flex flex-wrap items-center gap-3 max-md:order-last">
          <SharingPills view={view} />
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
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
          <MoreMenu
            testId={PLAYBOOK_EDITOR_TEST_IDS.more}
            items={[
              {
                label: 'Duplicate',
                testId: PLAYBOOK_EDITOR_TEST_IDS.duplicateItem,
                disabled: busy,
                onSelect: () => void duplicate(),
              },
              ...(view.isOwner
                ? [
                    {
                      label: 'Delete…',
                      testId: PLAYBOOK_EDITOR_TEST_IDS.deleteItem,
                      danger: true,
                      onSelect: () => setDeleting(true),
                    },
                  ]
                : []),
            ]}
          />
          {actions}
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
          if (deleted) leave(() => void navigate('/playbooks'));
        }}
      />
    </div>
  );
}

const PILL = 'pill pill-neutral';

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
