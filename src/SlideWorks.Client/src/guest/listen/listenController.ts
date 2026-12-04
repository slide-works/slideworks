import {
  readChoices,
  readVoice,
  writeChoice,
  writeVoice,
  type ChoiceStore,
  type ListenRate,
} from '@slideworks/core/liveSpeech/listenChoices';
import {
  createListenQueue,
  isListenable,
  queuedLineOf,
  type QueuedLine,
} from '@slideworks/core/liveSpeech/listenQueue';
import { pickVoice, voiceTargets } from '@slideworks/core/liveSpeech/voicePick';
import type { CaptionLine } from '../../captions/types';
import type { AudienceStatus } from '../useAudience';
import type { ScreenLock } from './screenLock';
import type { SpeechEngine } from './speechEngine';
import type { ListenControl, StartChoice, WebVoice } from './types';

// The page's listening logic (C6), free of React so it runs against the fake engine and the fake screen lock.

// What the page reads from the controller; `shown` and the methods are added by the provider.
export type ListenState = Pick<
  ListenControl,
  | 'status'
  | 'readingSeq'
  | 'nextSeq'
  | 'skipped'
  | 'skippedAt'
  | 'sheetOpen'
  | 'language'
  | 'voices'
>;

export const LISTEN_STATE_OFF: ListenState = {
  status: 'off',
  readingSeq: null,
  nextSeq: null,
  skipped: 0,
  skippedAt: null,
  sheetOpen: false,
  language: null,
  voices: null,
};

// The page events the controller reacts to, behind a seam so tests drive them.
export type ListenHost = {
  isHidden(): boolean;
  onVisibility(cb: () => void): () => void;
  onPointerDown(cb: () => void): () => void;
};

export const documentHost = (doc: Document = document): ListenHost => ({
  isHidden: () => doc.visibilityState === 'hidden',
  onVisibility(cb) {
    doc.addEventListener('visibilitychange', cb);
    return () => doc.removeEventListener('visibilitychange', cb);
  },
  onPointerDown(cb) {
    doc.addEventListener('pointerdown', cb, true);
    return () => doc.removeEventListener('pointerdown', cb, true);
  },
});

export type ListenController = {
  getState(): ListenState;
  subscribe(cb: () => void): () => void;
  // Starts listening to the page and the lock; returns the cleanup, which also stops speech.
  attach(): () => void;
  hear(line: CaptionLine): void;
  setLanguage(language: string | null): void;
  setAudienceStatus(status: AudienceStatus): void;
  // C1: may reject with any refusal; the controller never lets one stop the speech.
  setHub(setListening: (listening: boolean) => Promise<void>): void;
  open(): void;
  closeSheet(): void;
  preview(voiceId: string): void;
  start(choice: StartChoice): void;
  stop(): void;
  resume(): void;
  setLandscapeCaptions(shown: boolean): void;
};

export type ListenDeps = {
  engine: SpeechEngine;
  screenLock: ScreenLock;
  store: ChoiceStore;
  host: ListenHost;
  // A monotonic clock in ms (performance.now()); skippedAt is read against it.
  now: () => number;
};

// Cancelling speech is followed by this wait, or the cancel's own error event, before the next speak.
export const CANCEL_SETTLE_MS = 100;
const NO_STARTS_BEFORE_RESUMABLE = 2;
const RATES: readonly ListenRate[] = [0.8, 1, 1.25, 1.5];

type Reason = 'listening' | 'landscapeCaptions';
type Reading = { key: number; line: QueuedLine; chunk: number; started: boolean };

export function createListenController(deps: ListenDeps): ListenController {
  const { engine, screenLock, store, host } = deps;
  const queue = createListenQueue();
  const subscribers = new Set<() => void>();
  let state: ListenState = LISTEN_STATE_OFF;
  let choice: StartChoice = { voiceId: null, rate: 1, zhHant: null };
  let voiceList: WebVoice[] = [];
  let nextKey = 0;
  let reading: Reading | null = null;
  let settling: ReturnType<typeof setTimeout> | null = null;
  let heardAny = false;
  let noStarts = 0;
  let epoch = 0;
  let sheetSerial = 0;
  let audience: AudienceStatus | null = null;
  let hub: (listening: boolean) => Promise<void> = () => Promise.resolve();
  // seq -> highest revision accepted; seqs already read or being read.
  const seen = new Map<number, number>();
  const finished = new Set<number>();
  const reasons = new Set<Reason>();
  let refused = false;

  const set = (patch: Partial<ListenState>) => {
    state = { ...state, ...patch };
    for (const cb of [...subscribers]) cb();
  };

  // --- hub -----------------------------------------------------------------------------------------------------
  const send = (listening: boolean) => {
    void (async () => {
      try {
        await hub(listening);
      } catch {
        // A C1 refusal is not worded for the user: speech carries on and the next (re)join sends it again.
      }
    })();
  };

  // --- screen lock ---------------------------------------------------------------------------------------------
  const hold = () => {
    void screenLock.hold().then((result) => {
      refused = result === 'refused';
    });
  };
  const addReason = (reason: Reason) => {
    reasons.add(reason);
    hold();
  };
  const removeReason = (reason: Reason) => {
    if (reasons.delete(reason) && reasons.size === 0) {
      refused = false;
      screenLock.release();
    }
  };

  // --- speech --------------------------------------------------------------------------------------------------
  const cancelSpeech = () => {
    const wasSpeaking = reading !== null;
    reading = null;
    engine.cancel();
    if (!wasSpeaking) return;
    if (settling) clearTimeout(settling);
    settling = setTimeout(() => {
      settling = null;
      pump();
    }, CANCEL_SETTLE_MS);
  };

  const voiceFor = (language: string): { voiceId: string | null; lang: string } => {
    const targets = voiceTargets(language, choice.zhHant);
    const byId = (id: string | null) => voiceList.find((v) => v.id === id) ?? null;
    const voice =
      byId(choice.voiceId) ?? byId(readVoice(store, language)) ?? pickVoice(voiceList, targets);
    // A voice the tap chose is used even before the list is known; the engine reads an unknown id as no voice.
    return {
      voiceId: voice?.id ?? choice.voiceId,
      lang: voice?.lang ?? targets[0] ?? language,
    };
  };

  const speakChunk = (line: QueuedLine, chunk: number) => {
    const key = ++nextKey;
    const me: Reading = { key, line, chunk, started: false };
    reading = me;
    set({ readingSeq: line.seq, nextSeq: queue.newest()?.seq ?? null });
    const live = () => reading === me;
    const { voiceId, lang } = voiceFor(line.lang);
    engine.speak(
      { key, text: line.chunks[chunk]!, lang, voiceId, rate: choice.rate },
      {
        start() {
          if (!live()) return;
          me.started = true;
          noStarts = 0;
        },
        end() {
          if (!live()) return;
          if (chunk + 1 < line.chunks.length) return speakChunk(line, chunk + 1);
          finished.add(line.seq);
          heardAny = true;
          reading = null;
          pump();
        },
        fail(code) {
          if (!live()) return;
          failed(me, code);
        },
      },
    );
  };

  const pump = () => {
    if (state.status !== 'listening' || reading !== null || settling !== null) return;
    const next = queue.next();
    if (next === null) {
      set({ readingSeq: null, nextSeq: null });
      return;
    }
    if (next.skipped > 0) set({ skipped: next.skipped, skippedAt: deps.now() });
    speakChunk(next.line, 0);
  };

  const failed = (me: Reading, code: 'notAllowed' | 'noVoice' | 'other') => {
    if (code === 'notAllowed') return goResumable(me.line);
    if (code === 'noVoice' && !heardAny) return giveUp('noVoice');
    if (!me.started && code === 'other') {
      noStarts += 1;
      if (noStarts >= NO_STARTS_BEFORE_RESUMABLE) return goResumable(me.line);
    }
    // This line is dropped; the next one starts once the engine has settled.
    finished.add(me.line.seq);
    cancelSpeech();
  };

  // Speech stopped on its own account: cancelled, the newest line kept for Resume, the hub told.
  const goResumable = (line: QueuedLine | null) => {
    const newest = queue.newest() ?? line;
    queue.clear();
    if (newest) queue.push(newest);
    cancelSpeech();
    send(false);
    removeReason('listening');
    set({ status: 'resumable', readingSeq: null, nextSeq: newest?.seq ?? null });
  };

  const giveUp = (status: 'off' | 'noVoice') => {
    const was = state.status;
    queue.clear();
    cancelSpeech();
    removeReason('listening');
    if (was === 'listening') send(false);
    set({ status, readingSeq: null, nextSeq: null, skipped: 0, skippedAt: null });
  };

  const forgetLines = () => {
    seen.clear();
    finished.clear();
    queue.clear();
  };

  const enter = () => {
    forgetLines();
    heardAny = false;
    noStarts = 0;
    epoch += 1;
    set({ status: 'listening', readingSeq: null, nextSeq: null, skipped: 0, skippedAt: null });
    send(true);
  };

  const refreshVoices = (after: () => void) => {
    const mine = epoch;
    void engine.voices().then((list) => {
      voiceList = list;
      if (mine === epoch) after();
    });
  };

  // --- page events ---------------------------------------------------------------------------------------------
  const onVisibility = () => {
    if (host.isHidden()) {
      if (state.status === 'listening') goResumable(reading?.line ?? null);
    } else if (reasons.size > 0) {
      hold();
    }
  };
  const onPointerDown = () => {
    if (refused && reasons.size > 0) hold();
  };

  return {
    getState: () => state,
    subscribe(cb) {
      subscribers.add(cb);
      return () => void subscribers.delete(cb);
    },
    attach() {
      const offs = [
        host.onVisibility(onVisibility),
        host.onPointerDown(onPointerDown),
        screenLock.onLost(() => {
          if (reasons.size > 0) hold();
        }),
      ];
      return () => {
        for (const off of offs) off();
        epoch += 1;
        if (settling) clearTimeout(settling);
        settling = null;
        reading = null;
        engine.cancel();
        if (state.status === 'listening') send(false);
        queue.clear();
        if (reasons.size > 0) {
          reasons.clear();
          refused = false;
          screenLock.release();
        }
        if (state.status !== 'off') {
          set({ status: 'off', readingSeq: null, nextSeq: null, skipped: 0, skippedAt: null });
        }
      };
    },
    hear(line) {
      if (state.status !== 'listening' && state.status !== 'resumable') return;
      if (state.language === null || !isListenable(line, state.language)) return;
      const held = seen.get(line.seq);
      if (held !== undefined && line.revision <= held) return;
      seen.set(line.seq, line.revision);
      // A revision of a line already read, or being read, is not read again.
      if (finished.has(line.seq) || reading?.line.seq === line.seq) return;
      const queued = queuedLineOf(line);
      if (queued.chunks.length === 0) return;
      if (state.status === 'resumable') queue.clear();
      queue.push(queued);
      set({ nextSeq: queue.newest()?.seq ?? null });
      pump();
    },
    setLanguage(language) {
      if (language === state.language) return;
      set({ language });
      forgetLines();
      choice = { ...choice, voiceId: null };
      if (state.status === 'off' || state.status === 'noVoice') return;
      cancelSpeech();
      set({ readingSeq: null, nextSeq: null });
      if (language === null) return giveUp('off');
      if (state.status !== 'listening') return;
      epoch += 1;
      send(true);
      refreshVoices(pump);
    },
    setHub(setListening) {
      hub = setListening;
    },
    setAudienceStatus(status) {
      const was = audience;
      audience = status;
      if (status === 'live' && was !== 'live' && state.status === 'listening') send(true);
    },
    open() {
      const mine = ++sheetSerial;
      set({ sheetOpen: true, voices: null });
      void engine.voices().then((list) => {
        voiceList = list;
        if (mine === sheetSerial) set({ voices: list });
      });
    },
    closeSheet: () => set({ sheetOpen: false }),
    preview(voiceId) {
      const voice = voiceList.find((v) => v.id === voiceId);
      if (voice) engine.preview(voice.id, voice.lang, voice.name);
    },
    start(picked) {
      // The tap's own work comes first, before anything can await.
      engine.unlock();
      addReason('listening');
      const language = state.language;
      if (language === null) return removeReason('listening');
      if (state.status === 'listening') return;
      choice = {
        voiceId: picked.voiceId,
        rate: RATES.find((r) => r === picked.rate) ?? 1,
        zhHant: picked.zhHant ?? readChoices(store).zhHant,
      };
      writeChoice(store, 'rate', RATES.find((r) => r === picked.rate) ?? 1);
      if (picked.zhHant !== null) writeChoice(store, 'zhHant', picked.zhHant);
      if (picked.voiceId !== null) writeVoice(store, language, picked.voiceId);
      set({ sheetOpen: false });
      enter();
    },
    stop() {
      if (state.status === 'off') return;
      giveUp('off');
    },
    resume() {
      engine.unlock();
      addReason('listening');
      if (state.status === 'listening') return;
      if (state.status !== 'resumable' || host.isHidden()) return removeReason('listening');
      const kept = queue.newest();
      const lang = state.language;
      forgetLines();
      if (kept !== null && lang !== null && kept.lang === lang) queue.push(kept);
      noStarts = 0;
      heardAny = false;
      epoch += 1;
      set({ status: 'listening', skipped: 0, skippedAt: null });
      send(true);
      pump();
    },
    setLandscapeCaptions(shown) {
      if (shown) addReason('landscapeCaptions');
      else removeReason('landscapeCaptions');
    },
  };
}
