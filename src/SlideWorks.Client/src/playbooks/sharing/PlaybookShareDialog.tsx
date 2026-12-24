import { useEffect, useState } from 'react';
import type { ItemSharingView } from '../../api/types';
import { getSharing, playbookFailure } from '../api';
import { PlaybookShareForm } from './PlaybookShareForm';
import { ShareDialogFrame } from './ShareDialogFrame';
import { PLAYBOOK_SHARE_TEST_IDS } from './testIds';

export type PlaybookShareDialogProps = {
  playbookId: string;
  playbookName: string;
  onClose(): void;
  // What the server holds after a save.
  onSaved(sharing: ItemSharingView): void;
};

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: ItemSharingView }
  | { kind: 'failed'; message: string };

// The owner's Share dialog. It reads who the playbook is shared with each time it opens, so it shows what was saved.
export function PlaybookShareDialog({
  playbookId,
  playbookName,
  onClose,
  onSaved,
}: PlaybookShareDialogProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let live = true;
    getSharing(playbookId).then(
      (view) => {
        if (live) setLoad({ kind: 'loaded', view });
      },
      (error: unknown) => {
        if (live) setLoad({ kind: 'failed', message: playbookFailure(error).message });
      },
    );
    return () => {
      live = false;
    };
  }, [playbookId]);

  if (load.kind === 'loaded') {
    return (
      <PlaybookShareForm
        playbookId={playbookId}
        playbookName={playbookName}
        view={load.view}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  }

  return (
    <ShareDialogFrame onClose={onClose}>
      {load.kind === 'loading' ? (
        <p className="px-[18px] py-3 text-meta text-ink-muted">Loading…</p>
      ) : (
        <p
          role="alert"
          data-testid={PLAYBOOK_SHARE_TEST_IDS.loadError}
          className="px-[18px] py-3 text-meta text-bad"
        >
          {load.message}
        </p>
      )}
      <footer className="flex justify-end border-t border-edge px-[18px] py-3">
        <button
          type="button"
          data-testid={PLAYBOOK_SHARE_TEST_IDS.cancel}
          className="btn-ghost"
          onClick={onClose}
        >
          Cancel
        </button>
      </footer>
    </ShareDialogFrame>
  );
}
