import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client';
import { UNREACHABLE } from '../translations/useAdminTranslations';
import type { AdminSpeechModelInput, AdminSpeechView } from './types';

// Every admin speech route sits under this path (SW-884 L5).
export const ADMIN_SPEECH_API = '/api/admin/speech';

export type AdminSpeechState =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: AdminSpeechView }
  | { kind: 'failed'; message: string };

const messageOf = (error: unknown) => (error instanceof ApiError ? error.message : UNREACHABLE);

// The Speech to text tab's one read of GET /api/admin/speech, and its three writes. Each write answers with the whole
// refreshed view, which replaces this one; a refused write keeps the view and sets `error` to the server's own wording
// (a call that never got an answer sets UNREACHABLE). The next call clears the error.
export function useAdminSpeech() {
  const [state, setState] = useState<AdminSpeechState>({ kind: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api.get<AdminSpeechView>(ADMIN_SPEECH_API).then(
      (view) => active && setState({ kind: 'loaded', view }),
      (failure: unknown) => active && setState({ kind: 'failed', message: messageOf(failure) }),
    );
    return () => {
      active = false;
    };
  }, []);

  // Resolves true when the write was accepted.
  const write = useCallback(async (call: Promise<AdminSpeechView>) => {
    setError(null);
    setBusy(true);
    try {
      setState({ kind: 'loaded', view: await call });
      return true;
    } catch (failure) {
      setError(messageOf(failure));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const makeActive = useCallback(
    (modelId: string) =>
      write(
        api.put<AdminSpeechView>(
          `${ADMIN_SPEECH_API}/models/${encodeURIComponent(modelId)}/active`,
          {},
        ),
      ),
    [write],
  );
  const remove = useCallback(
    (modelId: string) =>
      write(api.del<AdminSpeechView>(`${ADMIN_SPEECH_API}/models/${encodeURIComponent(modelId)}`)),
    [write],
  );
  const add = useCallback(
    (input: AdminSpeechModelInput) =>
      write(api.post<AdminSpeechView>(`${ADMIN_SPEECH_API}/models`, input)),
    [write],
  );

  return { state, error, busy, makeActive, remove, add };
}
