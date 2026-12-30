import { useCallback, useRef, useState } from 'react';
import { COUNTDOWN_FAILED } from '../CountdownSource';
import type { PresenterView } from '../presenterView';
import type { CountdownCommand, CountdownRequest } from '../types';

// The button a command is on: Start and Pause are the same one.
export const buttonOf = (command: CountdownCommand) =>
  command === 'start' || command === 'pause' ? 'toggle' : command;

export type CountdownCommands = {
  // The buttons with a call on its way.
  busy: readonly string[];
  // The failure line for a panel: empty unless the call that failed was for a slide the panel has a button for.
  errorFor(view: PresenterView | null): string;
  send(request: CountdownRequest): void;
};

// The presenter window's countdown calls, for the panel's buttons, the tool and the key C (C6). They go one after the
// other. A second press of a button whose call is unanswered does nothing, except + and −, where each press counts.
// A call that fails takes the presses waiting behind it with it: they were made before the failure could be seen.
export function useCountdownCommands(
  setCountdown: (command: CountdownCommand, key: string) => Promise<void>,
  connected: boolean,
): CountdownCommands {
  const [busy, setBusy] = useState<readonly string[]>([]);
  // The key of the request that failed last, until a call works.
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const failures = useRef(0);
  // The same, read synchronously, so two presses before a render still send one call.
  const sending = useRef(new Set<string>());
  const queue = useRef(Promise.resolve());

  const send = useCallback(
    ({ command, key }: CountdownRequest) => {
      if (!connected) return;
      const button = command === 'add' || command === 'subtract' ? null : buttonOf(command);
      if (button !== null) {
        if (sending.current.has(button)) return;
        sending.current.add(button);
        setBusy([...sending.current]);
      }
      const failuresAtPress = failures.current;
      queue.current = queue.current
        .then(() => {
          if (failures.current !== failuresAtPress) return;
          return setCountdown(command, key).then(
            () => setFailedKey(null),
            () => {
              failures.current += 1;
              setFailedKey(key);
            },
          );
        })
        .then(() => {
          if (button === null) return;
          sending.current.delete(button);
          setBusy([...sending.current]);
        });
    },
    [setCountdown, connected],
  );

  const errorFor = useCallback(
    (view: PresenterView | null) => {
      const buttons = view ? [...view.buttons, ...(view.waiting ? [view.waiting.button] : [])] : [];
      return buttons.some((button) => button.key === failedKey) ? COUNTDOWN_FAILED : '';
    },
    [failedKey],
  );

  return { busy, errorFor, send };
}
