import { ApiError, api } from '@slideworks/core/client';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAppRuntime } from '../platform/appRuntime';
import { signedInKey } from '../queries/queryClient';
import { deviceLabel, deviceTimeZone } from '../screens/talk/deviceLabel';
import {
  bearerFor,
  connectSpeaker,
  type SpeakerConnection,
  type SpeakerConnectionStatus,
} from './speakerConnection';
import type {
  PresentationMove,
  PresenterViewSummary,
  ReadingInCount,
  SpeakerControl,
  SpeakerHubLease,
  SpeakerSession,
  SpeakerState,
} from './types';

// GET /api/decks/{id}/presenter (presenter.json): the summary the parts read, plus the two look flags and the big screen's
// captions language. screenCaptions is optional: a server from before it sends none, which reads as heard with no choices.
type PresenterResponse = PresenterViewSummary & {
  look: { joinBar: boolean; captions: boolean };
  screenCaptions?: { language: string | null; languages: string[] };
};

const NOT_IN_CONTROL: SpeakerControl = { mine: false, name: null, handedCaptions: false };

// The real session: one bearer hub connection that joined the presentation (joined as a phone, taking control once after
// the first join), the presenter view, and the look flags. Nothing moves locally: every button sends a position and
// the screen shows what the server sends back (D4).
export function useDeviceSpeakerSession(deckId: string): SpeakerSession {
  const { session, platform } = useAppRuntime();
  const queryClient = useQueryClient();
  const key = useMemo(() => signedInKey('presenter', deckId), [deckId]);
  const presenter = useQuery({
    queryKey: key,
    queryFn: () => api.get<PresenterResponse>(`/api/decks/${encodeURIComponent(deckId)}/presenter`),
  });
  const [status, setStatus] = useState<SpeakerConnectionStatus>('connecting');
  const [state, setState] = useState<SpeakerState | null>(null);
  const [control, setControl] = useState<SpeakerControl>(NOT_IN_CONTROL);
  const [reading, setReading] = useState<ReadingInCount[]>([]);
  const connection = useRef<SpeakerConnection | null>(null);
  const latest = useRef<SpeakerState | null>(null);
  // The lease's own rejoin listeners: they outlive any one connection and are fired by the current one.
  const rejoinListeners = useRef(new Set<() => void>());

  useEffect(() => {
    latest.current = null;
    setState(null);
    setControl(NOT_IN_CONTROL);
    setReading([]);
    setStatus('connecting');
    const opened = connectSpeaker(
      { deckId, clientId: crypto.randomUUID(), label: deviceLabel(), timeZone: deviceTimeZone() },
      bearerFor(session, () => platform.apiOrigin()),
      {
        status: setStatus,
        state: (next) => {
          latest.current = next;
          setState(next);
        },
        control: setControl,
        reading: setReading,
        deckChanged: () => void queryClient.invalidateQueries({ queryKey: key }),
      },
    );
    connection.current = opened;
    const stopRelaying = opened.onRejoined(() => {
      [...rejoinListeners.current].forEach((notify) => notify());
    });
    return () => {
      stopRelaying();
      if (connection.current === opened) connection.current = null;
      opened.stop();
    };
  }, [deckId, session, platform, queryClient, key]);

  // The screen stays awake while the talk is live.
  const live = status === 'live';
  useEffect(() => {
    if (!live) return;
    void activateKeepAwakeAsync('speaker');
    return () => void deactivateKeepAwake('speaker');
  }, [live]);

  // One lease for the life of the screen; it reaches whichever connection is current.
  const hub = useMemo<SpeakerHubLease>(
    () => ({
      invoke: <T>(method: string, ...args: unknown[]) =>
        connection.current === null
          ? Promise.reject(new Error('Not connected'))
          : connection.current.invoke<T>(method, ...args),
      // Kept here, not on the connection, so a listener added before the connection exists (or while it is replaced)
      // still hears every successful re-JoinPresentation.
      onRejoined: (listener) => {
        rejoinListeners.current.add(listener);
        return () => void rejoinListeners.current.delete(listener);
      },
      rejoin: () => connection.current?.rejoin() ?? Promise.resolve(),
      slide: () => connection.current?.slide() ?? 1,
    }),
    [],
  );

  const move = useCallback((change: PresentationMove) => {
    const current = latest.current;
    if (current === null) return;
    void connection.current?.update({
      slide: current.slide,
      step: current.step,
      black: current.black,
      skipDeepDives: current.skipDeepDives,
      ...change,
    });
  }, []);
  const timer = useCallback((command: 'pause' | 'resume') => {
    void connection.current?.timer(command);
  }, []);
  const takeControl = useCallback(async () => connection.current?.takeControl(), []);

  const setChrome = useCallback(
    async (
      chrome: { joinBar: boolean } | { captions: boolean } | { captionsLanguage: string | null },
    ) => {
      await api.put(`/api/decks/${encodeURIComponent(deckId)}/look`, { chrome });
      await queryClient.invalidateQueries({ queryKey: key });
    },
    [deckId, queryClient, key],
  );

  const notFound =
    status === 'refused' || (presenter.error instanceof ApiError && presenter.error.status === 404);
  const view = presenter.data ?? null;
  return {
    status: notFound ? 'notFound' : (status as Exclude<SpeakerConnectionStatus, 'refused'>),
    view,
    state,
    joinBar: view?.look.joinBar ?? false,
    bigScreen: view?.look.captions ?? false,
    screenLanguage: view?.screenCaptions?.language ?? null,
    screenLanguages: view?.screenCaptions?.languages ?? [],
    move,
    timer,
    setJoinBar: (on) => setChrome({ joinBar: on }),
    setBigScreen: (on) => setChrome({ captions: on }),
    setScreenLanguage: (language) => setChrome({ captionsLanguage: language }),
    reading,
    hub,
    control,
    takeControl,
  };
}
