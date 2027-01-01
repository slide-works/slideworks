import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client';
import type { AdminBackupsView, BackupSettingsInput, BackupTestView } from '../../api/types';
import { ADMINS_ONLY, UNREACHABLE } from '../translations/useAdminTranslations';
import {
  destinationOf,
  draftFrom,
  isChanged,
  requestOf,
  canSave,
  type BackupDraft,
} from './backupDraft';

export const ADMIN_BACKUPS_API = '/api/admin/backups';
const POLL_MS = 5000;
// The server's words for a run refused because of another one. They stop being true when that run ends.
const ALREADY_RUNNING = 'A backup is already running.';

const sentence = (error: unknown) => (error instanceof ApiError ? error.message : UNREACHABLE);

// The page's data as last read, and the form: what is saved and what is typed. Reading again only ever replaces the
// data, so it never touches the form; a save replaces both.
type Loaded = { view: AdminBackupsView; saved: BackupDraft; draft: BackupDraft };
type State =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string; adminsOnly: boolean }
  | ({ kind: 'loaded' } & Loaded);

export function useAdminBackups() {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<BackupTestView | null>(null);
  // Counts the views applied, so a read that began before a save or a run doesn't put an older view back.
  const applied = useRef(0);
  // Counts the destinations typed, so the answer of a test of an earlier one is dropped.
  const destinations = useRef(0);

  const read = useCallback(async () => {
    const before = applied.current;
    try {
      const view = await api.get<AdminBackupsView>(ADMIN_BACKUPS_API);
      if (before !== applied.current) return;
      setReadError(null);
      if (view.state !== 'running') {
        setRunError((now) => (now === ALREADY_RUNNING ? null : now));
      }
      setState((now) =>
        now.kind === 'loaded'
          ? { ...now, view }
          : { kind: 'loaded', view, saved: draftFrom(view), draft: draftFrom(view) },
      );
    } catch (error) {
      // A read that began before a save or a run says nothing about how things are now.
      if (before !== applied.current) return;
      setReadError(sentence(error));
      setState((now) =>
        now.kind === 'loaded'
          ? now
          : {
              kind: 'failed',
              message: sentence(error),
              adminsOnly:
                error instanceof ApiError && error.status === 403 && error.message === ADMINS_ONLY,
            },
      );
    }
  }, []);

  useEffect(() => {
    void read();
  }, [read]);

  // While a backup runs, read again five seconds after the last answer.
  const running = state.kind === 'loaded' && state.view.state === 'running';
  useEffect(() => {
    if (!running) return;
    let active = true;
    let timer = 0;
    const wait = () => {
      timer = window.setTimeout(async () => {
        await read();
        if (active) wait();
      }, POLL_MS);
    };
    wait();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [running, read]);

  function change(part: Partial<BackupDraft>) {
    if (state.kind !== 'loaded') return;
    const draft = { ...state.draft, ...part };
    if (JSON.stringify(destinationOf(draft)) !== JSON.stringify(destinationOf(state.draft))) {
      destinations.current += 1;
      setTestResult(null);
    }
    setState((now) => (now.kind === 'loaded' ? { ...now, draft: { ...now.draft, ...part } } : now));
  }

  async function save(input: BackupSettingsInput) {
    setSaving(true);
    setSaveError(null);
    try {
      const view = await api.put<AdminBackupsView>(ADMIN_BACKUPS_API, input);
      applied.current += 1;
      setRunError(null);
      setReadError(null);
      setState({ kind: 'loaded', view, saved: draftFrom(view), draft: draftFrom(view) });
    } catch (error) {
      setSaveError(sentence(error));
    }
    setSaving(false);
  }

  async function runNow() {
    setStarting(true);
    setRunError(null);
    try {
      const view = await api.post<AdminBackupsView>(`${ADMIN_BACKUPS_API}/run`);
      applied.current += 1;
      setReadError(null);
      setState((now) => (now.kind === 'loaded' ? { ...now, view } : now));
    } catch (error) {
      setRunError(sentence(error));
      if (error instanceof ApiError && error.status === 409) await read();
    }
    setStarting(false);
  }

  async function test(draft: BackupDraft) {
    const asked = destinations.current;
    setTesting(true);
    setTestResult(null);
    let result: BackupTestView;
    try {
      result = await api.post<BackupTestView>(`${ADMIN_BACKUPS_API}/test`, destinationOf(draft));
    } catch (error) {
      result = { ok: false, message: sentence(error) };
    }
    if (asked === destinations.current) setTestResult(result);
    setTesting(false);
  }

  const loaded = state.kind === 'loaded' ? state : null;
  return {
    state,
    change,
    changed: loaded !== null && isChanged(loaded.draft, loaded.saved),
    savable: loaded !== null && canSave(loaded.draft, loaded.saved, loaded.view.settings === null),
    saving,
    saveError,
    save: () => loaded && void save(requestOf(loaded.draft)),
    starting,
    // A refused "Back up now", or else a read that failed after the page had loaded.
    cardError: runError ?? readError,
    runNow: () => void runNow(),
    testing,
    testResult,
    test: () => loaded && void test(loaded.draft),
  };
}
