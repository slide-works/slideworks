import { useMemo, useState, type ReactNode } from 'react';
import '../../api/client'; // configures the web platform, so choices go to localStorage as on the page
import { ListenSheet } from '../../guest/listen/ListenSheet';
import { ListenContext, LISTEN_OFF } from '../../guest/listen/useListen';
import type { ListenControl, StartChoice, WebVoice } from '../../guest/listen/types';

export type ListenCall =
  | { call: 'start'; choice: StartChoice }
  | { call: 'preview'; voiceId: string }
  | { call: 'open' }
  | { call: 'close' };

declare global {
  interface Window {
    __listenCalls?: ListenCall[];
  }
}

// A ListenSheet over a fake controller that holds the voices it was given and records every call on
// window.__listenCalls for the test to read. For what the real provider does with the engine on open, see
// ListenProviderHarness.
export function ListenSheetHarness({
  language,
  voices,
  status = 'off',
  placement = 'bottom',
}: {
  language: string;
  // null stays "checking" for ever.
  voices: WebVoice[] | null;
  status?: ListenControl['status'];
  placement?: 'bottom' | 'side';
}): ReactNode {
  const [open, setOpen] = useState(true);
  const record = (call: ListenCall) => (window.__listenCalls ??= []).push(call);
  const control = useMemo<ListenControl>(
    () => ({
      ...LISTEN_OFF,
      shown: true,
      status,
      language,
      speakerName: 'Sam Rivera',
      sheetOpen: open,
      voices,
      open: () => {
        record({ call: 'open' });
        setOpen(true);
      },
      closeSheet: () => {
        record({ call: 'close' });
        setOpen(false);
      },
      preview: (voiceId) => record({ call: 'preview', voiceId }),
      start: (choice) => record({ call: 'start', choice }),
    }),
    [status, language, open, voices],
  );
  return (
    <ListenContext value={control}>
      <button data-testid="harness-open" onClick={control.open}>
        reopen
      </button>
      <ListenSheet placement={placement} />
    </ListenContext>
  );
}
