import { PLAYBOOKS_TEST_IDS } from './testIds';
import type { PlaybookSharingView } from './types';

export type PlaybookShareDialogProps = {
  playbookId: string;
  open: boolean;
  // `changed` is the sharing the person saved, or null when nothing changed; the editor replaces its `sharing` with it.
  onClose(changed: PlaybookSharingView | null): void;
};

// The share dialog: Private, Named people or Anyone with the link, and the template warning.
// TODO: the levels, the viewers, the link and the template warning.
export function PlaybookShareDialog({ playbookId, open, onClose }: PlaybookShareDialogProps) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-label="Share playbook"
      data-testid={PLAYBOOKS_TEST_IDS.shareDialog}
      data-playbook={playbookId}
    >
      <h2 className="text-base font-bold text-ink">Share playbook</h2>
      <button type="button" onClick={() => onClose(null)}>
        Close
      </button>
    </div>
  );
}
