import type { CaptionsController, CaptionsSnapshot } from '../../captions/types';
import type { ModelStatus, ModelStore, ModelPaths } from '../../speech/models/types';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { SpeakerHubLease, SpeakerSession } from '../../speaker/types';
import { aPresenterView, aSpeakerState } from './builders';

// Fakes for the live-speech seams. Each keeps a stable snapshot until something changes, as useSyncExternalStore needs.

export type FakeModelStore = ModelStore & {
  readonly calls: { method: string; args: unknown[] }[];
  set(statuses: ModelStatus[]): void;
};

export function fakeModelStore(
  manifest: SpeechModelView[] = [],
  statuses: ModelStatus[] = [],
  paths: Record<string, ModelPaths> = {},
): FakeModelStore {
  let current = statuses;
  const listeners = new Set<() => void>();
  const calls: FakeModelStore['calls'] = [];
  const record = (method: string, ...args: unknown[]) => {
    calls.push({ method, args });
    return Promise.resolve();
  };
  return {
    calls,
    set(next) {
      current = next;
      for (const listener of listeners) listener();
    },
    refresh: () => record('refresh'),
    statuses: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    download: (ids, options) => record('download', ids, options),
    cancel: (id) => record('cancel', id),
    pathsFor: (id) => paths[id] ?? null,
    manifest: () => manifest,
  };
}

export type FakeCaptionsController = CaptionsController & {
  readonly calls: { method: string; args: unknown[] }[];
  set(snapshot: CaptionsSnapshot): void;
};

export function fakeCaptionsController(snapshot: CaptionsSnapshot): FakeCaptionsController {
  let current = snapshot;
  const listeners = new Set<() => void>();
  const calls: FakeCaptionsController['calls'] = [];
  const record = (method: string, ...args: unknown[]) => {
    calls.push({ method, args });
    return Promise.resolve();
  };
  return {
    calls,
    set(next) {
      current = next;
      for (const listener of listeners) listener();
    },
    snapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: () => record('start'),
    pause: () => record('pause'),
    resume: () => record('resume'),
    stop: () => record('stop'),
    setListening: (langs) => void record('setListening', langs),
    setKeepTranscript: (on) => void record('setKeepTranscript', on),
    listMicrophones: () => void record('listMicrophones'),
    setMicrophone: (choice) => void record('setMicrophone', choice),
  };
}

export const aCaptionsSnapshot = (overrides: Partial<CaptionsSnapshot> = {}): CaptionsSnapshot => ({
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
  ...overrides,
});

export type FakeSpeakerHubLease = SpeakerHubLease & {
  readonly invokes: { method: string; args: unknown[] }[];
  // How many times rejoin() was called.
  readonly rejoins: number;
  respond(method: string, value: unknown): void;
  fireRejoined(): void;
};

export function fakeSpeakerHubLease(slide = 1): FakeSpeakerHubLease {
  const invokes: FakeSpeakerHubLease['invokes'] = [];
  const answers = new Map<string, unknown>();
  const listeners = new Set<() => void>();
  let rejoins = 0;
  return {
    invokes,
    get rejoins() {
      return rejoins;
    },
    respond: (method, value) => void answers.set(method, value),
    fireRejoined: () => listeners.forEach((listener) => listener()),
    invoke: <T>(method: string, ...args: unknown[]) => {
      invokes.push({ method, args });
      if (!answers.has(method))
        throw new Error(
          `fakeSpeakerHubLease: no answer configured for ${method}; call respond() first.`,
        );
      return Promise.resolve(answers.get(method) as T);
    },
    onRejoined(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    rejoin: () => {
      rejoins += 1;
      // The real lease fires onRejoined after each successful re-JoinPresentation.
      listeners.forEach((listener) => listener());
      return Promise.resolve();
    },
    slide: () => slide,
  };
}

export type FakeSpeakerSession = SpeakerSession & {
  readonly calls: { method: string; args: unknown[] }[];
};

// A live session on the presenter.json sample's deck at presentation-state.json's slide, with this phone in control.
export function fakeSpeakerSession(overrides: Partial<SpeakerSession> = {}): FakeSpeakerSession {
  const calls: FakeSpeakerSession['calls'] = [];
  const record = (method: string, ...args: unknown[]) => {
    calls.push({ method, args });
    return Promise.resolve();
  };
  return {
    calls,
    status: 'live',
    view: aPresenterView(),
    state: aSpeakerState(),
    joinBar: false,
    bigScreen: false,
    screenLanguage: null,
    screenLanguages: [],
    move: (change) => void record('move', change),
    timer: (command) => void record('timer', command),
    setJoinBar: (on) => record('setJoinBar', on),
    setBigScreen: (on) => record('setBigScreen', on),
    setScreenLanguage: (language) => record('setScreenLanguage', language),
    reading: [],
    hub: fakeSpeakerHubLease(),
    control: { mine: true, name: null, handedCaptions: false },
    takeControl: () => record('takeControl'),
    ...overrides,
  };
}
