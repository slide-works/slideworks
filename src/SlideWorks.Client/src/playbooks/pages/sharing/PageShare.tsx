import { useEffect, useRef, useState } from 'react';
import type { ItemSharingView } from '../../../api/types';
import { shareLabel } from '../../../components/sharing/shareLabel';
import { getPage, pageFailure } from '../api';
import type { PageEditorView, PageUsedIn } from '../types';
import { PageShareDialog } from './PageShareDialog';
import { PAGE_SHARE_TEST_IDS } from './testIds';

export type PageShared = Pick<PageEditorView, 'visibility' | 'shared'>;

export type PageShareProps = {
  view: PageEditorView;
  // Who can open the page after a saved change; the editor replaces only these.
  onShared(next: PageShared): void;
  onUsedInChanged(usedIn: PageUsedIn): void;
};

const PILL = 'rounded-full bg-panel-2 px-2 py-0.5 text-xs font-medium text-ink';

// The sharing part of the editor's title row. The owner gets the pill and Share; anyone else sees how they got the page
// and whether they can edit it.
export function PageShare({ view, onShared, onUsedInChanged }: PageShareProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  // After a confirmed change both dialogs go at once, so neither can hand focus back.
  useEffect(() => {
    if (wasOpen.current && !open) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  if (!view.isOwner) {
    return (
      <>
        <span data-testid={PAGE_SHARE_TEST_IDS.pill} className={PILL}>
          {view.through === null
            ? shareLabel({ level: view.visibility, shared: null })
            : `Through ${view.through}`}
        </span>
        <span data-testid={PAGE_SHARE_TEST_IDS.access} className={PILL}>
          {view.canEdit ? 'Can edit' : 'Can view'}
        </span>
        <span className="flex-1" />
      </>
    );
  }

  const applied = async (sharing: ItemSharingView) => {
    onShared({
      visibility: sharing.level,
      // A team the directory deleted isn't counted.
      shared: {
        people: sharing.people.length,
        teams: sharing.teams.filter((team) => !team.gone).length,
      },
    });
    setOpen(false);
    try {
      onUsedInChanged((await getPage(view.id)).usedIn);
    } catch (failure) {
      setError(pageFailure(failure).message);
    }
  };

  return (
    <>
      <span data-testid={PAGE_SHARE_TEST_IDS.pill} className={PILL}>
        {shareLabel({ level: view.visibility, shared: view.shared })}
      </span>
      <span className="flex-1" />
      <button
        ref={buttonRef}
        type="button"
        data-testid={PAGE_SHARE_TEST_IDS.open}
        className="btn-ghost"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Share
      </button>
      {error !== null && (
        <p
          role="alert"
          data-testid={PAGE_SHARE_TEST_IDS.failure}
          className="order-last basis-full text-meta text-bad"
        >
          {error}
        </p>
      )}
      {open && (
        <PageShareDialog
          page={view}
          onCancel={() => setOpen(false)}
          onApplied={(sharing) => void applied(sharing)}
          onUsedInChanged={onUsedInChanged}
        />
      )}
    </>
  );
}
