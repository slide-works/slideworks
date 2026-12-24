import { useId, type ReactNode } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { PLAYBOOK_SHARE_TEST_IDS } from './testIds';

// The dialog and its title, the same while loading as once loaded.
export function ShareDialogFrame({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const titleId = useId();
  const bodyId = useId();
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={bodyId}
      testId={PLAYBOOK_SHARE_TEST_IDS.dialog}
      onClose={onClose}
    >
      <header className="px-[18px] pt-4">
        <h2 id={titleId} className="text-base font-bold text-ink">
          Share this playbook
        </h2>
        <p id={bodyId} className="text-meta text-ink-muted">
          Who can find and run it, and who can edit it with you.
        </p>
      </header>
      {children}
    </ModalDialog>
  );
}
