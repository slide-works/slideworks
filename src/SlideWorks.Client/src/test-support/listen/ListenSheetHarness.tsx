import { useMemo, useState, type ReactNode } from 'react';
import { ListenSheet } from '../../guest/listen/ListenSheet';
import { ListenContext, LISTEN_OFF } from '../../guest/listen/useListen';
import type { ListenControl, StartChoice, WebVoice } from '../../guest/listen/types';

export type ListenCall =
  | { call: 'start'; choice: StartChoice }
  | { call: 'preview'; voiceId: string }
  | { call: 'open'; voicesChecked: true }
  | { call: 'close' };

declare global {
  interface Window {
    __listenCalls?: ListenCall[];
  }
}

// A ListenSheet over a stateful fake controller: open() answers voices after the page calls resolveVoices (here: at
// once for a list, never for null), and every call is recorded on window.__listenCalls for the test to read.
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
  const [loaded, setLoaded] = useState<WebVoice[] | null>(voices);
  const record = (call: ListenCall) => (window.__listenCalls ??= []).push(call);
  const control = useMemo<ListenControl>(
    () => ({
      ...LISTEN_OFF,
      shown: true,
      status,
      language,
      speakerName: 'Sam Rivera',
      sheetOpen: open,
      voices: loaded,
      open: () => {
        record({ call: 'open', voicesChecked: true });
        setLoaded(null);
        setOpen(true);
        setTimeout(() => setLoaded(voices), 0);
      },
      closeSheet: () => {
        record({ call: 'close' });
        setOpen(false);
      },
      preview: (voiceId) => record({ call: 'preview', voiceId }),
      start: (choice) => record({ call: 'start', choice }),
    }),
    [status, language, open, loaded, voices],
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
