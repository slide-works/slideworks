import { useCallback, useRef, useState } from 'react';
import type { WheelView } from '../presenterView';
import type { WheelCommand, WheelRequest } from '../types';

export const WHEEL_FAILED = "Couldn't change the wheel. Check your connection and try again.";

// Says which button a request is on, to look it up in `busy`.
export const wheelButtonId = ({ command, key, index }: WheelRequest) =>
  `${key} ${command} ${index ?? ''}`;

export type WheelCommands = {
  // The wheelButtonId of every button with a call on its way.
  busy: readonly string[];
  // The failure line for a screen: empty unless the call that failed was for the slide the view is of.
  errorFor(view: WheelView | null): string;
  send(request: WheelRequest): void;
};

// The presenter's wheel calls, for the window's buttons, ticks and the key W, and the remote's strip (C7). They go one
// after the other. A second press of a button whose call is unanswered does nothing. A call that fails takes the
// presses waiting behind it with it: they were made before the failure could be seen.
export function useWheelCommands(
  setWheel: (command: WheelCommand, key: string, index?: number) => Promise<void>,
  connected: boolean,
): WheelCommands {
  const [busy, setBusy] = useState<readonly string[]>([]);
  // The key of the request that failed last, until a call works.
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const failures = useRef(0);
  // The same as busy, read synchronously, so two presses before a render still send one call.
  const sending = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());

  const send = useCallback(
    (request: WheelRequest) => {
      if (!connected) return;
      const id = wheelButtonId(request);
      if (sending.current.has(id)) return;
      sending.current.add(id);
      setBusy([...sending.current]);
      const { command, key, index } = request;
      const failuresAtPress = failures.current;
      queue.current = queue.current
        .then(() => {
          if (failures.current !== failuresAtPress) return;
          return setWheel(command, key, index).then(
            () => setFailedKey(null),
            () => {
              failures.current += 1;
              setFailedKey(key);
            },
          );
        })
        .then(() => {
          sending.current.delete(id);
          setBusy([...sending.current]);
        });
    },
    [setWheel, connected],
  );

  const errorFor = useCallback(
    (view: WheelView | null) => (view && view.key === failedKey ? WHEEL_FAILED : ''),
    [failedKey],
  );

  return { busy, errorFor, send };
}
