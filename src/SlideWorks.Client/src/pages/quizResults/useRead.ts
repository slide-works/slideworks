import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';

export type Read<T> =
  { kind: 'loading' } | { kind: 'loaded'; value: T } | { kind: 'failed'; message: string };

const LOADING = { kind: 'loading' } as const;

// One GET for what `key` names, read again when the key changes. An answer for an earlier key is never shown.
export function useRead<T>(key: string, read: () => Promise<T>): Read<T> {
  const [result, setResult] = useState<{ key: string; read: Read<T> } | null>(null);
  useEffect(() => {
    let live = true;
    read().then(
      (value) => {
        if (live) setResult({ key, read: { kind: 'loaded', value } });
      },
      (error: unknown) => {
        const message = error instanceof ApiError ? error.message : "Can't reach SlideWorks.";
        if (live) setResult({ key, read: { kind: 'failed', message } });
      },
    );
    return () => {
      live = false;
    };
    // The key stands for what read asks, so a new function for the same key doesn't ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return result?.key === key ? result.read : LOADING;
}
