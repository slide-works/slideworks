// The app's listening controller (C9), without React: the guest's captions in, the native module (C8) out, and the
// state the Listen sheet, the mini player, the headphones toast and the page (C7 listenState) read.
//
// One line goes to the native module at a time. This queue is the waiting list, so D9 (more than three lines waiting:
// drop to the newest) is decided here, and `enqueue(line, true)` tells native to drop what it holds.
import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import {
  readChoices,
  readVoice,
  writeChoice,
  writeVoice,
  type ListenChoices,
  type PlaysOn,
} from '@slideworks/core/liveSpeech/listenChoices';
import {
  createListenQueue,
  isListenable,
  queuedLineOf,
  showsListen,
  type QueuedLine,
} from '@slideworks/core/liveSpeech/listenQueue';
import { pickVoice, voiceTargets } from '@slideworks/core/liveSpeech/voicePick';
import type { KeyValueStore } from '@slideworks/core/platform';
import type { RelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import type { GuestConnection } from '../guest/guestConnection.types';
import type {
  AudioOutput,
  LiveSpeechNative,
  NativeVoice,
  SetPlaysOnResult,
} from '../../modules/live-speech/src/LiveSpeech.types';
import { languageName } from '../speech/languageName';
import type { AppListen, ZhHantChoice } from './types';

export type AppListenState = Omit<
  AppListen,
  | 'open'
  | 'closeSheet'
  | 'start'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'previewVoice'
  | 'choose'
  | 'askEarpiece'
  | 'showRoutePicker'
  | 'openVoiceInstaller'
>;

export type AppListenActions = Pick<
  AppListen,
  | 'open'
  | 'closeSheet'
  | 'start'
  | 'stop'
  | 'pause'
  | 'resume'
  | 'previewVoice'
  | 'choose'
  | 'askEarpiece'
  | 'showRoutePicker'
  | 'openVoiceInstaller'
>;

export type AppListenController = AppListenActions & {
  getState(): AppListenState;
  subscribe(cb: () => void): () => void;
  // The language the page last reported (C7).
  setLanguage(language: string | null): void;
  dispose(): void;
};

export type AppListenDeps = {
  connection: GuestConnection;
  // Null where the app has no native module.
  liveSpeech: LiveSpeechNative | null;
  kv: KeyValueStore;
  // Where listenState goes (the WebView sink). The only producer of it.
  post(message: AppToGuest): void;
  // The clock for skippedAt (D45).
  now(): number;
};

type Playing = { id: string; line: QueuedLine; chunk: number };

const IDLE_STATUSES = ['off', 'noVoice'];

export function createAppListenController(deps: AppListenDeps): AppListenController {
  const { connection, liveSpeech, kv } = deps;
  const queue = createListenQueue();
  let waitingSeqs: number[] = [];
  let spoken: string[] = [];
  let voicesLoaded = false;
  let sessionActive = false;
  let ending = false;
  let expectedJumps = 0;
  let lineCounter = 0;
  // Set when the queue was cut down to its newest line: that line goes in with replaceQueued.
  let replaceNext = false;
  let current: Playing | null = null;
  const started = new Set<number>();
  const listeners = new Set<() => void>();
  let lastPosted = '';
  let lastNowPlaying = '';

  const choices: ListenChoices = readChoices(kv);
  let state: AppListenState = {
    shown: false,
    status: 'off',
    error: null,
    language: null,
    voices: [],
    voice: null,
    rate: choices.rate,
    zhHant: choices.zhHant,
    playsOn: choices.playsOn,
    outputs: [],
    playsOnRefused: null,
    pendingOutput: null,
    earpiece: 'undetermined',
    readingSeq: null,
    nextSeq: null,
    skipped: 0,
    skippedAt: null,
    lastOutput: null,
    sheetOpen: false,
  };

  // Every state change goes through here: subscribers are told, and the page hears when listenState changed.
  function set(patch: Partial<AppListenState>, forcePost = false) {
    state = { ...state, ...patch };
    state.shown = showsListen(spoken, state.language);
    state.nextSeq = waitingSeqs[0] ?? null;
    post(forcePost);
    for (const listener of [...listeners]) listener();
  }

  function post(force: boolean) {
    const message: AppToGuest = {
      type: 'listenState',
      status: state.status,
      readingSeq: state.readingSeq,
      nextSeq: state.nextSeq,
      skipped: state.skipped,
      skippedAt: state.skippedAt,
    };
    const key = JSON.stringify(message);
    if (!force && key === lastPosted) return;
    lastPosted = key;
    deps.post(message);
  }

  const hubListening = (listening: boolean) => {
    // C1: a refusal is nobody's to word. Listening on the phone carries on and the connection sends it again on its
    // next (re)join.
    connection.setListening(listening).catch(() => undefined);
  };

  function pickCurrentVoice(
    language: string | null,
    voices: NativeVoice[],
    zhHant: ZhHantChoice | null,
  ) {
    if (language === null) return null;
    const stored = readVoice(kv, language);
    const storedVoice = stored === null ? undefined : voices.find((v) => v.id === stored);
    if (storedVoice) return storedVoice;
    const found = pickVoice(
      voices.map((v) => ({ ...v, lang: v.locale })),
      voiceTargets(language, zhHant),
    );
    return found ? (voices.find((v) => v.id === found.id) ?? null) : null;
  }

  function idleStatus(): AppListenState['status'] {
    const needsVoice =
      state.language !== null &&
      voicesLoaded &&
      state.voice === null &&
      voiceTargets(state.language, state.zhHant).length > 0;
    return needsVoice && state.shown ? 'noVoice' : 'off';
  }

  function refreshIdle() {
    if (IDLE_STATUSES.includes(state.status) && !sessionActive) set({ status: idleStatus() });
  }

  async function loadVoices() {
    if (!liveSpeech) return;
    try {
      const voices = await liveSpeech.getVoices();
      voicesLoaded = true;
      set({ voices, voice: pickCurrentVoice(state.language, voices, state.zhHant) });
      endIfVoiceLost();
      refreshIdle();
    } catch {
      voicesLoaded = true;
    }
  }

  // The selected voice is gone while a session is on: nothing can be read, so the session ends and the sheet asks for one.
  function endIfVoiceLost() {
    if (state.voice !== null || IDLE_STATUSES.includes(state.status)) return;
    dropAll();
    endNative();
    set({ status: 'noVoice', readingSeq: null, skipped: 0, skippedAt: null, lastOutput: null });
    hubListening(false);
  }

  async function loadOutputs() {
    if (!liveSpeech) return;
    try {
      set({ outputs: await liveSpeech.getOutputs() });
    } catch {
      // Outputs stay as they were.
    }
  }

  function nowPlaying() {
    const view = connection.view;
    if (!view || state.language === null) return null;
    return {
      title: view.deckTitle,
      artist: `${view.presenterName} · ${languageName(state.language)} · LIVE`,
      artworkUri: null,
    };
  }

  function syncNowPlaying() {
    if (!liveSpeech || !sessionActive) return;
    const meta = nowPlaying();
    if (!meta) return;
    const key = JSON.stringify(meta);
    if (key === lastNowPlaying) return;
    lastNowPlaying = key;
    liveSpeech.updateNowPlaying(meta);
  }

  // Lines are read only while listening; the queue keeps filling while paused.
  function pump() {
    if (!liveSpeech || state.status !== 'listening' || current !== null) return;
    const next = queue.next();
    if (!next) return;
    if (next.skipped > 0) {
      waitingSeqs = [];
      set({ skipped: state.skipped + next.skipped, skippedAt: deps.now() });
    } else {
      waitingSeqs = waitingSeqs.slice(1);
    }
    started.add(next.line.seq);
    send(next.line, 0, next.skipped > 0 || replaceNext);
    replaceNext = false;
  }

  function send(line: QueuedLine, chunk: number, replaceQueued: boolean) {
    if (!liveSpeech || state.voice === null) return;
    lineCounter += 1;
    current = { id: `L${lineCounter}`, line, chunk };
    liveSpeech.enqueue(
      {
        id: current.id,
        text: line.chunks[chunk] ?? '',
        locale: state.voice.locale,
        voiceId: state.voice.id,
        rate: state.rate,
      },
      replaceQueued,
    );
    set({});
  }

  function lineEnded(id: string) {
    if (current === null || current.id !== id) return;
    const done = current;
    if (done.chunk + 1 < done.line.chunks.length) {
      send(done.line, done.chunk + 1, false);
      return;
    }
    current = null;
    set({ readingSeq: null });
    pump();
  }

  function dropAll() {
    queue.clear();
    waitingSeqs = [];
    current = null;
  }

  function collapseToNewest() {
    const waiting = queue.waiting();
    if (waiting === 0) return;
    // Native dropped what it held, so the newest waiting line goes in with replaceQueued.
    replaceNext = true;
    if (waiting === 1) return;
    const newest = queue.newest()!;
    queue.clear();
    queue.push(newest);
    waitingSeqs = [newest.seq];
    set({ skipped: state.skipped + waiting - 1, skippedAt: deps.now() });
  }

  function onCaption(event: Extract<RelayedEvent, { type: 'caption' }>) {
    if (state.language === null || !isListenable(event, state.language)) return;
    if (current !== null && current.line.seq === event.seq) return;
    if (started.has(event.seq)) return;
    const line = queuedLineOf(event);
    if (line.chunks.length === 0) return;
    queue.push(line);
    if (!waitingSeqs.includes(line.seq)) waitingSeqs = [...waitingSeqs, line.seq];
    set({});
    pump();
  }

  function onConnectionEvent(event: RelayedEvent) {
    if (event.type === 'captionsState') {
      spoken = event.listening;
      if (event.state === 'off') started.clear();
      set({});
      refreshIdle();
    } else if (event.type === 'caption') {
      onCaption(event);
    }
    syncNowPlaying();
  }

  async function applyPlaysOn(choice: PlaysOn): Promise<SetPlaysOnResult | 'stored'> {
    if (!liveSpeech) return 'unavailable';
    if (!sessionActive) {
      // D48: before startSession setPlaysOn does nothing. The choice is kept and applied when the session starts, but
      // the iOS microphone question is asked now.
      const needsMic =
        choice.kind === 'earpiece' ||
        (choice.kind === 'loudspeaker' && state.outputs.some((o) => o.kind === 'headphones'));
      if (needsMic) {
        const permission = await liveSpeech.earpiecePermission();
        if (permission !== 'granted') {
          set({ earpiece: permission, pendingOutput: choice, playsOnRefused: null });
          return 'needsPermission';
        }
        set({ earpiece: 'granted' });
      }
      keepPlaysOn(choice);
      return 'stored';
    }
    const result = await liveSpeech.setPlaysOn(choice);
    if (result === 'ok') {
      keepPlaysOn(choice);
    } else if (result === 'unavailable') {
      set({ playsOnRefused: 'unavailable', pendingOutput: null });
    } else {
      const permission = await liveSpeech.earpiecePermission();
      set({ pendingOutput: choice, earpiece: permission, playsOnRefused: null });
    }
    return result;
  }

  function keepPlaysOn(choice: PlaysOn) {
    writeChoice(kv, 'playsOn', choice);
    set({ playsOn: choice, playsOnRefused: null, pendingOutput: null });
  }

  async function start() {
    if (state.status === 'listening') return;
    if (!liveSpeech || state.language === null || state.voice === null) {
      set({ error: 'couldntStart', status: idleStatus() });
      return;
    }
    const meta = nowPlaying();
    if (!meta) {
      // No join view yet: there is nothing true to show on the lock screen.
      set({ error: 'couldntStart', status: idleStatus() });
      return;
    }
    try {
      await liveSpeech.startSession(meta);
    } catch {
      sessionActive = false;
      set({ error: 'couldntStart', status: 'off' });
      return;
    }
    sessionActive = true;
    lastNowPlaying = JSON.stringify(meta);
    // D48: the stored choice goes in right after startSession resolves, never before.
    const stored = state.playsOn;
    const result = await liveSpeech.setPlaysOn(stored);
    if (result === 'unavailable') {
      set({ playsOnRefused: 'unavailable' });
    } else if (result === 'needsPermission') {
      set({
        pendingOutput: stored,
        earpiece: await liveSpeech.earpiecePermission(),
      });
    }
    set({ error: null, status: 'listening', skipped: 0, skippedAt: null });
    hubListening(true);
    void loadOutputs();
    pump();
  }

  function endNative() {
    if (!liveSpeech || !sessionActive) return;
    sessionActive = false;
    ending = true;
    liveSpeech
      .endSession()
      .catch(() => undefined)
      .finally(() => {
        ending = false;
      });
  }

  function stop() {
    if (state.status === 'off' || state.status === 'noVoice') return;
    dropAll();
    endNative();
    set({ status: idleStatus(), readingSeq: null, skipped: 0, skippedAt: null, lastOutput: null });
    hubListening(false);
  }

  function pause() {
    if (state.status !== 'listening') return;
    liveSpeech?.pause();
    set({ status: 'paused' });
    hubListening(false);
  }

  function resume() {
    if (state.status !== 'paused' && state.status !== 'pausedHeadphones') return;
    if (!sessionActive) {
      // The session ended while paused (D47): resuming starts a new one.
      set({ status: 'off' });
      void start();
      return;
    }
    liveSpeech?.resume();
    set({ status: 'listening', lastOutput: null });
    hubListening(true);
    pump();
  }

  function onHeadphonesOut(payload: { output: string; outputsLeft: AudioOutput[] }) {
    if (state.status !== 'listening') return;
    // D46: native paused already; a chosen Loudspeaker or Earpiece never pauses.
    if (state.playsOn.kind === 'loudspeaker' || state.playsOn.kind === 'earpiece') {
      set({ outputs: payload.outputsLeft });
      return;
    }
    set({ status: 'pausedHeadphones', lastOutput: payload.output, outputs: payload.outputsLeft });
    hubListening(false);
  }

  function onSessionEnded() {
    if (ending) return;
    // Paused too long (D47), or the system ended it: the guest can resume, which starts a new session.
    sessionActive = false;
    current = null;
    const wasListening = state.status === 'listening';
    set({ status: 'paused', readingSeq: null });
    if (wasListening) hubListening(false);
  }

  function onInterruption(payload: { type: 'began' | 'ended'; shouldResume: boolean }) {
    if (payload.type === 'began') {
      if (state.status !== 'listening') return;
      liveSpeech?.pause();
      // Native dropped the line it was reading, so no completion will come for it.
      current = null;
      set({ status: 'paused', readingSeq: null });
      hubListening(false);
      return;
    }
    if (!payload.shouldResume || state.status !== 'paused' || !sessionActive) return;
    collapseToNewest();
    liveSpeech?.resume();
    set({ status: 'listening' });
    hubListening(true);
    pump();
  }

  function onRemoteCommand(command: 'play' | 'pause' | 'jumpToLive') {
    if (command === 'play') return resume();
    if (command === 'pause') return pause();
    if (expectedJumps > 0) {
      expectedJumps -= 1;
      return;
    }
    // One protocol (C8): native dropped its line and queue; the mirror is cleared and the newest plays next.
    // The newest line native holds: a waiting one, else the one being read (native drops it too).
    const newest = queue.newest() ?? current?.line ?? null;
    const waiting = queue.waiting();
    dropAll();
    set({ readingSeq: null });
    if (!newest || state.status !== 'listening') return;
    if (waiting > 1) set({ skipped: state.skipped + waiting - 1, skippedAt: deps.now() });
    started.add(newest.seq);
    send(newest, 0, true);
  }

  const subscriptions: { remove(): void }[] = [];
  if (liveSpeech) {
    subscriptions.push(
      liveSpeech.addListener('utteranceStart', ({ id }) => {
        if (current?.id === id) set({ readingSeq: current.line.seq });
      }),
      liveSpeech.addListener('utteranceDone', ({ id }) => lineEnded(id)),
      liveSpeech.addListener('utteranceError', ({ id, code }) => {
        if (current?.id !== id) return;
        if (code === 'voice_unavailable') void loadVoices();
        // The rest of that line is skipped; the next one plays.
        current = { ...current, chunk: current.line.chunks.length };
        lineEnded(id);
      }),
      liveSpeech.addListener('remoteCommand', ({ command }) => onRemoteCommand(command)),
      liveSpeech.addListener('headphonesOut', onHeadphonesOut),
      liveSpeech.addListener('outputsChanged', ({ outputs }) => set({ outputs })),
      liveSpeech.addListener('interruption', onInterruption),
      liveSpeech.addListener('sessionEnded', ({ reason }) => {
        if (reason === 'pausedTooLong' || !ending) onSessionEnded();
      }),
      liveSpeech.addListener('voicesChanged', () => void loadVoices()),
    );
  }
  const offEvents = connection.onEvent(onConnectionEvent);
  const offStatus = connection.onStatus(() => syncNowPlaying());
  void loadVoices();

  return {
    getState: () => state,
    subscribe(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
    setLanguage(language) {
      if (language === state.language) {
        post(true);
        return;
      }
      const wasActive = state.status !== 'off' && state.status !== 'noVoice';
      dropAll();
      started.clear();
      const voice = pickCurrentVoice(language, state.voices, state.zhHant);
      set({ language, voice, readingSeq: null, skipped: 0, skippedAt: null }, true);
      if (wasActive && sessionActive && liveSpeech && voice !== null) {
        // Stop the line being read in the old language; native answers with a jumpToLive command to ignore.
        expectedJumps += 1;
        liveSpeech.jumpToLive();
        syncNowPlaying();
        return;
      }
      if (wasActive) stop();
      refreshIdle();
    },
    open() {
      set({ sheetOpen: true });
      void loadVoices();
      void loadOutputs();
      void liveSpeech?.earpiecePermission().then((earpiece) => set({ earpiece }));
    },
    closeSheet() {
      // Not now on the microphone explainer: the request is dropped.
      set({ sheetOpen: false, pendingOutput: null });
    },
    start,
    stop,
    pause,
    resume,
    previewVoice(voiceId) {
      const voice = state.voices.find((v) => v.id === voiceId);
      if (!liveSpeech || !voice) return;
      liveSpeech
        .previewVoice(
          voice.id,
          voice.locale,
          state.language ? languageName(state.language) : voice.name,
        )
        .catch(() => undefined);
    },
    async choose(p) {
      if (p.voiceId !== undefined && state.language !== null) {
        writeVoice(kv, state.language, p.voiceId);
        set({ voice: pickCurrentVoice(state.language, state.voices, state.zhHant) });
      }
      if (p.rate !== undefined) {
        writeChoice(kv, 'rate', p.rate as ListenChoices['rate']);
        set({ rate: p.rate });
      }
      if (p.zhHant !== undefined) {
        writeChoice(kv, 'zhHant', p.zhHant);
        set({
          zhHant: p.zhHant,
          voice: pickCurrentVoice(state.language, state.voices, p.zhHant),
        });
        endIfVoiceLost();
        refreshIdle();
      }
      if (p.playsOn !== undefined) await applyPlaysOn(p.playsOn);
    },
    async askEarpiece() {
      if (!liveSpeech) return;
      const answer = await liveSpeech.requestEarpiecePermission();
      if (answer === 'denied') {
        set({ earpiece: 'denied', pendingOutput: null });
        return;
      }
      set({ earpiece: 'granted' });
      const pending = state.pendingOutput;
      if (pending) {
        set({ pendingOutput: null });
        await applyPlaysOn(pending);
      }
    },
    showRoutePicker() {
      liveSpeech?.showRoutePicker();
    },
    async openVoiceInstaller() {
      if (!liveSpeech) return;
      await liveSpeech.openVoiceInstaller();
      await loadVoices();
    },
    dispose() {
      offEvents();
      offStatus();
      for (const subscription of subscriptions) subscription.remove();
      listeners.clear();
      if (!IDLE_STATUSES.includes(state.status)) hubListening(false);
      if (sessionActive) endNative();
    },
  };
}
