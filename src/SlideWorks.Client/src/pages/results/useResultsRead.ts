import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

const COULD_NOT_LOAD = "Couldn't load the results.";

export type ResultsRead<T> =
  | { state: 'loading' }
  | { state: 'loaded'; value: T }
  // status is null when the server wasn't reached.
  | { state: 'failed'; status: number | null; message: string };

const LOADING = { state: 'loading' } as const;

function failureOf(error: unknown): ResultsRead<never> {
  if (!(error instanceof ApiError))
    return { state: 'failed', status: null, message: COULD_NOT_LOAD };
  // A refusal with no body of its own has the client's generic sentence and no code.
  return {
    state: 'failed',
    status: error.status,
    message: error.detail ?? error.code ?? COULD_NOT_LOAD,
  };
}

// One GET for what `key` names, read again when the key changes or on retry(). An answer for an earlier key is never
// shown.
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
        if (current) setResult({ key, attempt, read: failureOf(error) });
      },
    );
    return () => {
      current = false;
    };
    // The key stands for what read asks, so a new function for the same key doesn't ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const shown = result?.key === key && result.attempt === attempt ? result.read : LOADING;
  return { ...shown, retry };
}
