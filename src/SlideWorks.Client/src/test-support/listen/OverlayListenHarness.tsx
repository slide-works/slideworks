import { useMemo, useState, type ReactNode } from 'react';
import '../../api/client'; // configures the web platform, as on the page
import { ListenSheet } from '../../guest/listen/ListenSheet';
import { OverlayListenButton } from '../../guest/listen/OverlayListenButton';
import { ListenContext, LISTEN_OFF } from '../../guest/listen/useListen';
import type { ListenControl } from '../../guest/listen/types';

declare global {
  interface Window {
    __overlayCalls?: string[];
  }
}

// The overlay's Listen button and the side-panel sheet over a fake controller: open shows the sheet, start flips the
// status to listening and stop back, and every call is recorded on window.__overlayCalls.
export function OverlayListenHarness({
  status = 'off',
}: {
  status?: ListenControl['status'];
}): ReactNode {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [current, setCurrent] = useState(status);
  const record = (call: string) => (window.__overlayCalls ??= []).push(call);
  const control = useMemo<ListenControl>(
    () => ({
      ...LISTEN_OFF,
      shown: true,
      status: current,
      language: 'th',
      speakerName: 'Sam Rivera',
      sheetOpen,
      voices: [],
      open: () => {
        record('open');
        setSheetOpen(true);
      },
      closeSheet: () => setSheetOpen(false),
      stop: () => {
        record('stop');
        setCurrent('off');
      },
      resume: () => {
        record('resume');
        setCurrent('listening');
      },
    }),
    [current, sheetOpen],
  );
  return (
    <ListenContext value={control}>
      <OverlayListenButton />
      <ListenSheet placement="side" />
    </ListenContext>
  );
}
