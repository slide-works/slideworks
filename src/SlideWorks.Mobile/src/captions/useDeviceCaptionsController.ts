import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { useLiveSpeechServices } from '../liveSpeech/services';
import type { SpeakerSession } from '../speaker/types';
import { createDeviceSpeechEngine } from '../speech/createDeviceSpeechEngine';
import { createCaptionsController, type MicPermission } from './createCaptionsController';
import type { CaptionsController } from './types';

const mic = {
  async check(): Promise<MicPermission> {
    const p = await getRecordingPermissionsAsync();
    if (p.granted) return 'granted';
    return p.canAskAgain && p.status === 'undetermined' ? 'undetermined' : 'denied';
  },
  async request(): Promise<'granted' | 'denied'> {
    return (await requestRecordingPermissionsAsync()).granted ? 'granted' : 'denied';
  },
};

// The real controller. It follows the session's control and connection, and stops with the screen.
export function useDeviceCaptionsController(session: SpeakerSession): CaptionsController {
  const { modelStore } = useLiveSpeechServices();
  const latest = useRef(session);
  latest.current = session;
  const hub = session.hub;
  const controller = useMemo(
    () =>
      createCaptionsController({
        hub,
        deckId: () => latest.current.state?.deckId ?? latest.current.view?.id ?? null,
        models: modelStore,
        createEngine: createDeviceSpeechEngine,
        mic,
        onAppState: (listener) => {
          const subscription = AppState.addEventListener('change', listener);
          return () => subscription.remove();
        },
        now: Date.now,
      }),
    [hub, modelStore],
  );
  // Subscribed in an effect, not while rendering: the hub lease and the app state outlive a render that is thrown away.
  useEffect(() => controller.attach(), [controller]);

  const { mine, name, handedCaptions } = session.control;
  useEffect(() => {
    controller.setControl({ mine, name, handedCaptions });
  }, [controller, mine, name, handedCaptions]);
  const live = session.status === 'live';
  useEffect(() => {
    controller.setConnected(live);
  }, [controller, live]);

  useSyncExternalStore(controller.subscribe, controller.snapshot);
  return controller;
}
