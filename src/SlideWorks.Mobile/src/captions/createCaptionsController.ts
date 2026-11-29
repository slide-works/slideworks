import type {
  CaptionSegment,
  CaptionsStateSummary,
  CaptionsUpdate,
} from '@slideworks/core/liveSpeech/captions';
import { HUB_METHODS, HUB_REFUSALS, isHubRefusal } from '@slideworks/core/liveSpeech/hubNames';
import type { SpeakerControl, SpeakerHubLease } from '../speaker/types';
import type { ModelStore } from '../speech/models/types';
import type { HeardLine, SpeechEngine } from '../speech/types';
import type { CaptionsController, CaptionsSnapshot } from './types';

// D5: on reconnect only lines heard in the last 30 s are sent.
export const QUEUE_WINDOW_MS = 30_000;

export const MIC_DENIED = "SlideWorks can't hear you. Allow the microphone in Settings.";

export type MicPermission = 'granted' | 'denied' | 'undetermined';

export type CaptionsControllerDeps = {
  hub: SpeakerHubLease;
  // The deck the session joined; null until it has.
  deckId: () => string | null;
  models: ModelStore;
  createEngine: (models: ModelStore, listening: string[]) => Promise<SpeechEngine>;
  mic: { check(): Promise<MicPermission>; request(): Promise<'granted' | 'denied'> };
  // Fires with the app's state each time it changes ('active', 'background', 'inactive').
  onAppState: (listener: (state: string) => void) => () => void;
  now: () => number;
};

// What the hook adds to the contract: the session's control and connection, which the screen feeds in.
export type SessionCaptionsController = CaptionsController & {
  setControl(control: SpeakerControl): void;
  setConnected(connected: boolean): void;
  dispose(): void;
};

export function createCaptionsController(deps: CaptionsControllerDeps): SessionCaptionsController {
  const { hub, models } = deps;
  let snap: CaptionsSnapshot = {
    state: 'off',
    pausedBy: null,
    listening: ['en'],
    heard: [],
    ticker: null,
    queued: 0,
    keepTranscript: false,
    mic: 'unknown',
    error: null,
  };
  const listeners = new Set<() => void>();
  let engine: SpeechEngine | null = null;
  // Bumped whenever a run starts or stops, so a stale start or line is dropped.
  let generation = 0;
  let control: SpeakerControl = { mine: true, name: null, handedCaptions: false };
  let connected = true;
  let queue: HeardLine[] = [];
  // The highest seq sent, so a restarted engine (which counts from 1) keeps counting up within this controller.
  let seqBase = 0;
  let maxSeq = 0;
  let rejoinTried = false;
  // Sends go one after another, so order holds across live lines, SetCaptions and the queue flush.
  let chain: Promise<void> = Promise.resolve();

  const set = (patch: Partial<CaptionsSnapshot>) => {
    snap = { ...snap, ...patch };
    listeners.forEach((l) => l());
  };
  const isRunning = (): boolean =>
    snap.state === 'starting' || snap.state === 'live' || snap.state === 'offline';
  const serial = (task: () => Promise<void>) => {
    chain = chain.then(task, task);
    return chain;
  };

  const modelsReady = (): boolean => {
    const manifest = models.manifest();
    const statuses = models.statuses();
    const ready = (id: string) => statuses.some((s) => s.id === id && s.state === 'ready');
    const vad = manifest.some((m) => m.purpose === 'vad' && ready(m.id));
    const stt = manifest.some(
      (m) =>
        m.purpose === 'stt' && ready(m.id) && m.languages.some((l) => snap.listening.includes(l)),
    );
    return vad && stt;
  };

  const update = (
    state: CaptionsUpdate['state'],
    pausedBy: CaptionsUpdate['pausedBy'],
  ): CaptionsUpdate => ({
    state,
    listening: snap.listening,
    keepTranscript: snap.keepTranscript,
    pausedBy,
  });

  const setCaptions = async (u: CaptionsUpdate): Promise<void> => {
    const deckId = deps.deckId();
    if (deckId === null) throw new Error(HUB_REFUSALS.notPresenting);
    await hub.invoke<CaptionsStateSummary>(HUB_METHODS.setCaptions, deckId, u);
  };

  const stopEngine = async (): Promise<void> => {
    generation += 1;
    const current = engine;
    engine = null;
    seqBase = maxSeq;
    if (current !== null) await current.stop();
  };

  // Another phone holds control (or took it while we were sending): stop, tell nobody, the server already paused.
  const handOver = async (): Promise<void> => {
    await stopEngine();
    queue = [];
    set({ state: 'paused', pausedBy: 'handedOver', ticker: null, queued: 0, error: null });
  };

  // Called on any hub failure. Returns true when it was a refusal we handled.
  const onRefused = async (error: unknown): Promise<boolean> => {
    if (isHubRefusal(error, HUB_REFUSALS.notInControl)) {
      await handOver();
      return true;
    }
    if (isHubRefusal(error, HUB_REFUSALS.notPresenting)) {
      if (!rejoinTried) {
        rejoinTried = true;
        try {
          await hub.rejoin();
        } catch {
          // Reported below.
        }
      }
      set({ state: 'offline', error: HUB_REFUSALS.notPresenting });
      return true;
    }
    return false;
  };

  const sendLine = async (line: HeardLine): Promise<void> => {
    const deckId = deps.deckId();
    if (deckId === null) throw new Error(HUB_REFUSALS.notPresenting);
    const segment: CaptionSegment = {
      seq: line.seq + seqBase,
      kind: line.kind,
      lang: line.lang,
      slide: hub.slide(),
      heardAtMs: line.heardAtMs,
      sttMs: line.sttMs,
      text: line.text,
      sttModel: line.modelId,
      confidence: line.confidence,
    };
    maxSeq = Math.max(maxSeq, segment.seq);
    await hub.invoke(HUB_METHODS.sendCaption, deckId, segment);
  };

  const prune = () => {
    const cutoff = deps.now() - QUEUE_WINDOW_MS;
    queue = queue.filter((l) => l.heardAtMs >= cutoff);
  };

  // SetCaptions(Live), then the lines heard in the last 30 s, in order (D5).
  const recover = async (): Promise<void> => {
    if (!isRunning() || !control.mine) return;
    try {
      await setCaptions(update('live', null));
      prune();
      const lines = queue;
      queue = [];
      set({ queued: 0 });
      for (const line of lines) await sendLine(line);
      rejoinTried = false;
      set({ state: 'live', error: null });
    } catch (error) {
      if (!(await onRefused(error))) set({ state: 'offline', error: errorText(error) });
    }
  };

  const handleLine = (line: HeardLine, gen: number) => {
    if (gen !== generation) return;
    if (line.kind === 'final') {
      set({
        heard: [...snap.heard, { seq: line.seq + seqBase, lang: line.lang, text: line.text }].slice(
          -3,
        ),
        ticker: null,
      });
    } else {
      set({ ticker: line.text });
    }
    void serial(async () => {
      if (gen !== generation || !control.mine) return;
      if (!connected || snap.state === 'offline') {
        if (line.kind === 'final') {
          queue.push(line);
          prune();
          set({ queued: queue.length });
        }
        return;
      }
      try {
        await sendLine(line);
      } catch (error) {
        if (isHubRefusal(error, HUB_REFUSALS.captionsNotLive)) {
          if (line.kind === 'final') queue.push(line);
          set({ queued: queue.length });
          await recover();
        } else if (isHubRefusal(error, HUB_REFUSALS.badCaption)) {
          // This line is bad; the next may not be.
        } else if (await onRefused(error)) {
          if (line.kind === 'final' && (snap as CaptionsSnapshot).state === 'offline')
            queue.push(line);
          set({ queued: queue.length });
        } else {
          if (line.kind === 'final') queue.push(line);
          set({ state: 'offline', queued: queue.length, error: errorText(error) });
        }
      }
    });
  };

  // Stops the engine and releases the mic at once, then tells the server.
  const pauseWith = async (by: 'speaker' | 'leftApp'): Promise<void> => {
    if (!isRunning()) return;
    set({ state: 'paused', pausedBy: by, ticker: null });
    await stopEngine();
    queue = [];
    set({ queued: 0 });
    await serial(async () => {
      if (!control.mine) return;
      try {
        await setCaptions(update('paused', by));
      } catch (error) {
        if (!(await onRefused(error))) set({ error: errorText(error) });
      }
    });
  };

  const run = async (): Promise<void> => {
    if (!control.mine) return;
    if (!modelsReady()) {
      set({ state: 'needsSetup', error: null });
      return;
    }
    const gen = ++generation;
    set({ state: 'starting', pausedBy: null, error: null });
    let permission = await deps.mic.check();
    if (permission === 'undetermined') permission = await deps.mic.request();
    if (gen !== generation) return;
    if (permission !== 'granted') {
      set({ state: 'off', mic: 'denied', error: MIC_DENIED });
      return;
    }
    set({ mic: 'granted' });
    try {
      const created = await deps.createEngine(models, snap.listening);
      if (gen !== generation) {
        await created.stop();
        return;
      }
      engine = created;
      rejoinTried = false;
      await serial(() => setCaptions(update('live', null)));
      if (gen !== generation) return;
      set({ state: connected ? 'live' : 'offline' });
      await created.start((line) => handleLine(line, gen));
    } catch (error) {
      if (gen !== generation) return;
      if (!(await onRefused(error))) {
        await stopEngine();
        set({ state: 'off', ticker: null, error: errorText(error) });
      }
    }
  };

  const restartIfRunning = async (): Promise<void> => {
    if (!isRunning()) return;
    await stopEngine();
    await run();
  };

  const unsubscribeAppState = deps.onAppState((state) => {
    if (state === 'background') void pauseWith('leftApp');
  });

  // Reconnect: wait for the hub's rejoin, then Live and the queue.
  const unsubscribeRejoined = hub.onRejoined(() => {
    connected = true;
    void serial(recover);
  });

  return {
    snapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: run,
    resume: run,
    pause: () => pauseWith('speaker'),
    async stop() {
      const wasOn = snap.state !== 'off' && snap.state !== 'needsSetup';
      const wasRunning = isRunning();
      await stopEngine();
      queue = [];
      set({ state: 'off', pausedBy: null, heard: [], ticker: null, queued: 0, error: null });
      if (wasOn && control.mine && (wasRunning || snap.pausedBy !== 'handedOver')) {
        await serial(async () => {
          try {
            await setCaptions(update('off', null));
          } catch (error) {
            await onRefused(error);
          }
        });
      }
    },
    setListening(langs) {
      set({ listening: langs });
      void restartIfRunning();
    },
    setKeepTranscript(on) {
      set({ keepTranscript: on });
      if (isRunning() && control.mine) {
        void serial(async () => {
          try {
            await setCaptions(update('live', null));
          } catch (error) {
            await onRefused(error);
          }
        });
      }
    },
    setControl(next) {
      const before = control;
      control = next;
      if (before.mine && !next.mine) {
        // The server already paused the room: no SetCaptions.
        if (isRunning() || snap.state === 'paused') void handOver();
      } else if (!before.mine && next.mine && next.handedCaptions) {
        // Start again only when the models and the mic are ready; otherwise stay paused.
        set({ state: 'paused', pausedBy: 'handedOver' });
        void (async () => {
          if (!modelsReady() || (await deps.mic.check()) !== 'granted') return;
          await run();
        })();
      }
    },
    setConnected(next) {
      connected = next;
      if (!next && snap.state === 'live') set({ state: 'offline' });
    },
    dispose() {
      unsubscribeAppState();
      unsubscribeRejoined();
      void stopEngine();
    },
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
