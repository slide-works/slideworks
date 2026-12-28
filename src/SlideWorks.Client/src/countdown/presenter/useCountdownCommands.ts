import { useCallback, useRef, useState } from 'react';
import { COUNTDOWN_FAILED } from '../CountdownSource';
import type { CountdownCommand, CountdownRequest } from '../types';

// The button a command is on: Start and Pause are the same one.
export const buttonOf = (command: CountdownCommand) =>
  command === 'start' || command === 'pause' ? 'toggle' : command;

export type CountdownCommands = {
  // The buttons with a call on its way.
  busy: ReadonlySet<string>;
  error: string;
  send(request: CountdownRequest): void;
};

// The presenter window's countdown calls, for the panel's buttons, the tool and the key C (C6). They go one after the
// other. A second press of a button whose call is unanswered does nothing, except + and −, where each press counts.
export function useCountdownCommands(
  setCountdown: (command: CountdownCommand, key: string) => Promise<void>,
  connected: boolean,
): CountdownCommands {
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState('');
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
        setBusy(new Set(sending.current));
      }
      queue.current = queue.current
        .then(() => setCountdown(command, key))
        .then(
          () => setError(''),
          () => setError(COUNTDOWN_FAILED),
        )
        .then(() => {
          if (button === null) return;
          sending.current.delete(button);
          setBusy(new Set(sending.current));
        });
    },
    [setCountdown, connected],
  );

  return { busy, error, send };
}
