import { useEffect, useId, useRef, useState } from 'react';
import type { ItemSharingView } from '../../../api/types';
import { ModalDialog } from '../../../components/sharing/ModalDialog';
import { getSharing } from '../api';
import { PageShareForm, type PageShareFormProps } from './PageShareForm';
import { failureSentence } from './failureSentence';
import { PAGE_SHARE_TEST_IDS } from './testIds';

export type PageShareDialogProps = Omit<PageShareFormProps, 'sharing' | 'busyRef'>;

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; sharing: ItemSharingView }
  | { kind: 'failed'; message: string };

// "Share this page", for the owner. It reads the sharing each time it opens.
export function PageShareDialog(props: PageShareDialogProps) {
  const { page, onCancel } = props;
  const titleId = useId();
  const descriptionId = useId();
  const busyRef = useRef(false);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useEffect(() => {
    let active = true;
    getSharing(page.id).then(
      (sharing) => active && setLoad({ kind: 'loaded', sharing }),
      (cause: unknown) => active && setLoad({ kind: 'failed', message: failureSentence(cause) }),
    );
    return () => {
      active = false;
    };
  }, [page.id]);

  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={descriptionId}
      testId={PAGE_SHARE_TEST_IDS.dialog}
      onClose={() => {
        if (!busyRef.current) onCancel();
      }}
    >
      <header className="px-[18px] pt-4 pb-1.5">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          Share this page
        </h2>
        <p id={descriptionId} className="mt-1 text-meta text-ink-muted">
          Who can open it, and who can edit it with you.
        </p>
      </header>
      {load.kind === 'loaded' ? (
        <PageShareForm {...props} sharing={load.sharing} busyRef={busyRef} />
      ) : (
        <div className="grid gap-3 px-[18px] pt-2.5 pb-4">
          {load.kind === 'failed' ? (
            <p
              role="alert"
              data-testid={PAGE_SHARE_TEST_IDS.loadError}
              className="text-meta text-bad"
            >
              {load.message}
            </p>
          ) : (
            <p role="status" className="text-meta text-ink-muted">
              Loading…
            </p>
          )}
          <button
            type="button"
            data-testid="sharing-cancel"
            className="btn-ghost justify-self-end"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      )}
    </ModalDialog>
  );
}
