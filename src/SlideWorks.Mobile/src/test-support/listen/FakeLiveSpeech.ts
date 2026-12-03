// A fake of the live-speech native module (contract C8) for Jest and Vitest. It keeps C8's order rule (calls before
// startSession have no effect, except the ones C8 lists), plays one line at a time and exposes `__test` to drive what
// the device would do: finish or fail the line being spoken, press a lock-screen button, plug headphones out.
import type {
  AudioOutput,
  EarpiecePermission,
  LiveSpeechEvents,
  LiveSpeechNative,
  NativeVoice,
  NowPlaying,
  PlaysOn,
  SetPlaysOnResult,
  SpokenLine,
  StartSessionError,
} from '../../../modules/live-speech/src/LiveSpeech.types';

type Listener = (payload: never) => void;

export type FakeLiveSpeechState = {
  // True between startSession and endSession.
  active: boolean;
  paused: boolean;
  nowPlaying: NowPlaying | null;
  // The line being spoken, and the lines waiting behind it.
  current: SpokenLine | null;
  queued: SpokenLine[];
  // Every line enqueue() was given, with the replaceQueued it came with.
  enqueued: { line: SpokenLine; replaceQueued: boolean }[];
  voices: NativeVoice[];
  outputs: AudioOutput[];
  playsOn: PlaysOn;
  // What the next setPlaysOn answers (the choice is kept only on 'ok').
  playsOnResult: SetPlaysOnResult;
  earpiece: EarpiecePermission;
  // What requestEarpiecePermission resolves.
  earpieceAnswer: 'granted' | 'denied';
  // Makes the next startSession reject with this code.
  failNextStart: StartSessionError | null;
  installerOpened: number;
  routePickerShown: number;
  previews: { voiceId: string; locale: string; text: string }[];
  // Every call, in order, by function name.
  calls: string[];
};

export type FakeLiveSpeech = LiveSpeechNative & {
  __test: {
    state: FakeLiveSpeechState;
    emit<E extends keyof LiveSpeechEvents>(event: E, payload: LiveSpeechEvents[E]): void;
    // The device finished the current line: utteranceDone, then the next one starts.
    finishCurrent(): void;
    // The current line failed: utteranceError, then the next one starts.
    failCurrent(code: LiveSpeechEvents['utteranceError']['code']): void;
    listenerCount(event: keyof LiveSpeechEvents): number;
    reset(): void;
  };
};

const initialState = (): FakeLiveSpeechState => ({
  active: false,
  paused: false,
  nowPlaying: null,
  current: null,
  queued: [],
  enqueued: [],
  voices: [],
  outputs: [{ id: 'loudspeaker', kind: 'loudspeaker', name: 'Loudspeaker' }],
  playsOn: { kind: 'automatic' },
  playsOnResult: 'ok',
  earpiece: 'granted',
  earpieceAnswer: 'granted',
  failNextStart: null,
  installerOpened: 0,
  routePickerShown: 0,
  previews: [],
  calls: [],
});

export function createFakeLiveSpeech(): FakeLiveSpeech {
  let state = initialState();
  const listeners = new Map<string, Set<Listener>>();

  const emit = <E extends keyof LiveSpeechEvents>(event: E, payload: LiveSpeechEvents[E]) =>
    [...(listeners.get(event) ?? [])].forEach((listener) => listener(payload as never));

  const startNext = () => {
    state.current = null;
    if (!state.active || state.paused) return;
    const next = state.queued.shift();
    if (!next) return;
    state.current = next;
    emit('utteranceStart', { id: next.id });
  };

  const call = (name: string) => state.calls.push(name);

  const fake: LiveSpeechNative = {
    async startSession(meta) {
      call('startSession');
      if (state.failNextStart) {
        const code = state.failNextStart;
        state.failNextStart = null;
        throw new Error(code);
      }
      state.active = true;
      state.paused = false;
      state.nowPlaying = meta;
    },
    updateNowPlaying(meta) {
      call('updateNowPlaying');
      if (state.active && state.nowPlaying) state.nowPlaying = { ...state.nowPlaying, ...meta };
    },
    enqueue(line, replaceQueued) {
      call('enqueue');
      if (!state.active) return;
      state.enqueued.push({ line, replaceQueued });
      if (replaceQueued) state.queued = [];
      state.queued.push(line);
      if (!state.current) startNext();
    },
    jumpToLive() {
      call('jumpToLive');
      if (!state.active) return;
      state.current = null;
      state.queued = [];
      emit('remoteCommand', { command: 'jumpToLive' });
    },
    pause() {
      call('pause');
      if (state.active) state.paused = true;
    },
    resume() {
      call('resume');
      if (!state.active) return;
      state.paused = false;
      if (!state.current) startNext();
    },
    async endSession() {
      call('endSession');
      if (!state.active) return;
      state.active = false;
      state.paused = false;
      state.current = null;
      state.queued = [];
      state.nowPlaying = null;
      emit('sessionEnded', { reason: 'ended' });
    },
    async getVoices() {
      call('getVoices');
      return state.voices;
    },
    async previewVoice(voiceId, locale, text) {
      call('previewVoice');
      state.previews.push({ voiceId, locale, text });
    },
    async openVoiceInstaller() {
      call('openVoiceInstaller');
      state.installerOpened += 1;
      return true;
    },
    async getOutputs() {
      call('getOutputs');
      return state.outputs;
    },
    async setPlaysOn(choice) {
      call('setPlaysOn');
      // Before startSession it has no effect: nothing is kept and nothing could be applied.
      if (!state.active) return 'unavailable';
      if (state.playsOnResult === 'ok') state.playsOn = choice;
      return state.playsOnResult;
    },
    async earpiecePermission() {
      call('earpiecePermission');
      return state.earpiece;
    },
    async requestEarpiecePermission() {
      call('requestEarpiecePermission');
      state.earpiece = state.earpieceAnswer;
      return state.earpieceAnswer;
    },
    showRoutePicker() {
      call('showRoutePicker');
      state.routePickerShown += 1;
    },
    addListener(event, listener) {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(listener as Listener);
      listeners.set(event, set);
      return { remove: () => void set.delete(listener as Listener) };
    },
  };

  return Object.assign(fake, {
    __test: {
      get state() {
        return state;
      },
      emit,
      finishCurrent() {
        const line = state.current;
        if (!line) return;
        emit('utteranceDone', { id: line.id });
        startNext();
      },
      failCurrent(code: LiveSpeechEvents['utteranceError']['code']) {
        const line = state.current;
        if (!line) return;
        emit('utteranceError', { id: line.id, code });
        startNext();
      },
      listenerCount: (event: keyof LiveSpeechEvents) => listeners.get(event)?.size ?? 0,
      reset() {
        state = initialState();
        listeners.clear();
      },
    },
  }) as FakeLiveSpeech;
}

// The one instance jest.setup.ts hands to the app as the native module; it is reset before each test.
export const fakeLiveSpeech = createFakeLiveSpeech();
