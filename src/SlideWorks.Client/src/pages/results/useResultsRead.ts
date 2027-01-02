import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

const COULD_NOT_LOAD = "Couldn't load the results.";

export type ResultsRead<T> =
  | { state: 'loading' }
  | { state: 'loaded'; value: T }
  // status is null when the server wasn't reached.
  | { state: 'failed'; status: number | null; message: string };

const LOADING = { state: 'loading' } as const;

// A read again that is refused, or finds nothing, takes the loaded value away. Any other failure leaves it.
const ENDS_THE_VALUE: (number | null)[] = [401, 403, 404];

// What a failed request says on this page.
export function failureOf(error: unknown): Extract<ResultsRead<never>, { state: 'failed' }> {
  if (!(error instanceof ApiError))
    return { state: 'failed', status: null, message: COULD_NOT_LOAD };
  // A refusal with no body of its own has the client's generic sentence and no code.
  return {
    state: 'failed',
    status: error.status,
    message: error.detail ?? error.code ?? COULD_NOT_LOAD,
  };
}

// One GET for what `key` names, read again when the key changes or on retry(). A loaded value stays while it is read
// again. An answer for an earlier key is never shown.
export function useResultsRead<T>(
  key: string,
  read: () => Promise<T>,
): ResultsRead<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    attempt: number;
    read: ResultsRead<T>;
  } | null>(null);
  useEffect(() => {
    let current = true;
    read().then(
      (value) => {
        if (current) setResult({ key, attempt, read: { state: 'loaded', value } });
      },
      (error: unknown) => {
        if (!current) return;
        const failure = failureOf(error);
        setResult((before) =>
          before?.key === key &&
          before.read.state === 'loaded' &&
          !ENDS_THE_VALUE.includes(failure.status)
            ? { ...before, attempt }
            : { key, attempt, read: failure },
        );
      },
    );
    return () => {
      current = false;
    };
    // The key stands for what read asks, so a new function for the same key doesn't ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const held = result?.key === key ? result : null;
  // While it is read again, a loaded value is still shown and a failure isn't.
  const shown =
    held && (held.attempt === attempt || held.read.state === 'loaded') ? held.read : LOADING;
  return { ...shown, retry };
}
