import { useState } from 'react';
import { PlaybookShareDialog } from '../PlaybookShareDialog';
import type { PlaybookSharingView } from '../types';

// Component tests only: a Share button that opens the dialog the way the editor does, and shows what onClose handed back.
export function PlaybookShareDialogHarness({ playbookId }: { playbookId: string }) {
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<PlaybookSharingView | null | 'never'>('never');
  return (
    <>
      <button type="button" data-testid="open-playbook-share" onClick={() => setOpen(true)}>
        Share
      </button>
      <output data-testid="harness-closed">
        {closed === 'never' ? 'open' : closed === null ? 'null' : JSON.stringify(closed)}
      </output>
      <PlaybookShareDialog
        playbookId={playbookId}
        open={open}
        onClose={(changed) => {
          setOpen(false);
          setClosed(changed);
        }}
      />
    </>
  );
}
