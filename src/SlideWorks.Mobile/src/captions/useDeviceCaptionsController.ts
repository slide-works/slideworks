import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { platform } from '@slideworks/core/platform';
import { useLiveSpeechServices } from '../liveSpeech/services';
import type { SpeakerSession } from '../speaker/types';
import { createDeviceSpeechEngine } from '../speech/createDeviceSpeechEngine';
import { listMics } from '../speech/listMics';
import { readMicChoice, writeMicChoice } from '../speech/mics';
import {
  createCaptionsController,
  type MicPermission,
  type SessionCaptionsController,
} from './createCaptionsController';
import type { CaptionsController, CaptionsSnapshot } from './types';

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

// The choice is kept in the app's persistent store, so the next talk starts on the same mic.
const microphones = {
  list: listMics,
  saved: () => readMicChoice(platform().persistentStore()),
  save: (choice: Parameters<typeof writeMicChoice>[1]) =>
    writeMicChoice(platform().persistentStore(), choice),
};

// What the hook returns before its effect has created the controller.
const OFF: CaptionsSnapshot = {
  state: 'off',
  pausedBy: null,
  listening: ['en'],
  heard: [],
  ticker: null,
  queued: 0,
  keepTranscript: false,
  mic: 'unknown',
  microphone: null,
  microphones: [],
  error: null,
};

// A stable, controller-shaped front for whichever controller the effect currently has live. A disposed controller is
// never reused: each effect setup binds a fresh one (so StrictMode's setup, cleanup, setup ends with a live controller).
function createBinding() {
  let target: SessionCaptionsController | null = null;
  let unsubscribe: (() => void) | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  const ready = Promise.resolve();
  const binding: CaptionsController & {
    bind(next: SessionCaptionsController | null): void;
    setControl: SessionCaptionsController['setControl'];
    setConnected: SessionCaptionsController['setConnected'];
  } = {
    bind(next) {
      unsubscribe?.();
      target = next;
      unsubscribe = next ? next.subscribe(notify) : null;
      notify();
    },
    snapshot: () => target?.snapshot() ?? OFF,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: () => target?.start() ?? ready,
    pause: () => target?.pause() ?? ready,
    resume: () => target?.resume() ?? ready,
    stop: () => target?.stop() ?? ready,
    setListening: (langs) => target?.setListening(langs),
    setKeepTranscript: (on) => target?.setKeepTranscript(on),
    listMicrophones: () => target?.listMicrophones(),
    setMicrophone: (choice) => target?.setMicrophone(choice),
    setControl: (control) => target?.setControl(control),
    setConnected: (connected) => target?.setConnected(connected),
  };
  return binding;
}

// The real controller. It follows the session's control and connection, and stops with the screen.
export function useDeviceCaptionsController(session: SpeakerSession): CaptionsController {
  const { modelStore } = useLiveSpeechServices();
  const latest = useRef(session);
  latest.current = session;
  const hub = session.hub;
  const binding = useMemo(createBinding, []);

  // Created, attached and disposed inside the effect: a disposed controller is never reused, and nothing outlives a
  // render that is thrown away.
  useEffect(() => {
    const controller = createCaptionsController({
      hub,
      deckId: () => latest.current.state?.deckId ?? latest.current.view?.id ?? null,
      models: modelStore,
      createEngine: createDeviceSpeechEngine,
      mic,
      microphones,
      onAppState: (listener) => {
        const subscription = AppState.addEventListener('change', listener);
        return () => subscription.remove();
      },
      now: Date.now,
    });
    const { control, status } = latest.current;
    controller.setControl({
      mine: control.mine,
      name: control.name,
      handedCaptions: control.handedCaptions,
    });
    controller.setConnected(status === 'live');
    controller.attach();
    binding.bind(controller);
    return () => {
      binding.bind(null);
      controller.dispose();
    };
  }, [binding, hub, modelStore]);

  const { mine, name, handedCaptions } = session.control;
  useEffect(() => {
    binding.setControl({ mine, name, handedCaptions });
  }, [binding, mine, name, handedCaptions]);
  const live = session.status === 'live';
  useEffect(() => {
    binding.setConnected(live);
  }, [binding, live]);

  useSyncExternalStore(binding.subscribe, binding.snapshot);
  return binding;
}
