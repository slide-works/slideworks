import type {
  CaptionSegment,
  CaptionsStateSummary,
  CaptionsUpdate,
} from '@slideworks/core/liveSpeech/captions';
import { HUB_METHODS, HUB_REFUSALS, isHubRefusal } from '@slideworks/core/liveSpeech/hubNames';
import type { SpeakerControl, SpeakerHubLease } from '../speaker/types';
import { findMic, type MicChoice, type MicInput } from '../speech/mics';
import type { ModelStore } from '../speech/models/types';
import type { HeardLine, SpeechEngine } from '../speech/types';
import { HEARD_LINES, type CaptionsController, type CaptionsSnapshot } from './types';

// D5: on reconnect only lines heard in the last 30 s are sent.
export const QUEUE_WINDOW_MS = 30_000;

export const MIC_DENIED = "SlideWorks can't hear you. Allow the microphone in Settings.";

export type MicPermission = 'granted' | 'denied' | 'undetermined';

export type CaptionsControllerDeps = {
  hub: SpeakerHubLease;
  // The deck the session joined; null until it has.
  deckId: () => string | null;
  models: ModelStore;
  // micId: a connected mic's id; null lets the phone pick.
  createEngine: (
    models: ModelStore,
    listening: string[],
    micId: string | null,
  ) => Promise<SpeechEngine>;
  mic: { check(): Promise<MicPermission>; request(): Promise<'granted' | 'denied'> };
  // The mics connected now, and the speaker's saved choice (null: the phone picks).
  microphones: {
    list(): MicInput[];
    saved(): MicChoice | null;
    save(choice: MicChoice | null): void;
  };
  // Fires with the app's state each time it changes ('active', 'background', 'inactive').
  onAppState: (listener: (state: string) => void) => () => void;
  now: () => number;
};

// What the hook adds to the contract: the session's control and connection, which the screen feeds in.
export type SessionCaptionsController = CaptionsController & {
  setControl(control: SpeakerControl): void;
  setConnected(connected: boolean): void;
  // Starts following the app's state and the hub's rejoins; call it from an effect, never during render. The returned
  // function (also `dispose`) detaches and stops the engine.
  attach(): () => void;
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
    microphone: deps.microphones.saved(),
    microphones: [],
    error: null,
  };
  const listeners = new Set<() => void>();
  let engine: SpeechEngine | null = null;
  // Bumped whenever an engine stops or starts, so a line from a stale engine is dropped.
  let generation = 0;
  // Bumped by every lifecycle action (start, resume, pause, stop, restart, hand-over). An action that finds the epoch
  // moved on has been superseded: it abandons its work and sends nothing, so the latest action wins.
  let epoch = 0;
  let control: SpeakerControl = { mine: true, name: null, handedCaptions: false };
  let connected = true;
  // Finals heard while the hub was unreachable, oldest first, each with the seq it got when it was heard (D5).
  // Partials are never queued: a partial is superseded by its final and is stale by the time the hub is back, so
  // only finals go into this queue and only finals are resent. Entries leave it only after their send succeeds.
  let queue: CaptionSegment[] = [];
  // Bumped each time the queue is emptied on purpose (pause, stop, hand-over): a line heard before that, still waiting
  // its turn on the chain, is dropped with it. A restart does not bump it: lines heard before a restart still go.
  let discards = 0;
  // Seq is controller-wide: a restarted engine counts from 1, so its lines are offset by the highest seq handed out.
  // A line gets its seq the moment it is heard (a partial and its final share it) and keeps it in the queue.
  let seqBase = 0;
  let maxSeq = 0;
  // The newest SetCaptions the server has not yet acknowledged. A later action replaces it; it is sent when the hub is
  // reachable (after the rejoin if it was not), so a Paused(leftApp) taken during a reconnect is not lost to a Live.
  let pending: CaptionsUpdate | null = null;
  let rejoinTried = false;
  // True from the moment the server acknowledged Live until it acknowledged Paused or Off: only then does an engine
  // that fails to start owe the server an Off.
  let serverLive = false;
  // Everything that touches the hub or the engine runs one after another, so order holds across the lifecycle, live
  // lines, SetCaptions and the queue flush.
  let chain: Promise<void> = Promise.resolve();
  // Set by dispose(): terminal. No queued task runs, nothing is sent and no snapshot is written after it.
  let disposed = false;

  const clearQueue = () => {
    discards += 1;
    queue = [];
  };

  const set = (patch: Partial<CaptionsSnapshot>) => {
    snap = { ...snap, ...patch };
    listeners.forEach((l) => l());
  };
  // An empty list when the platform can't list its mics: the phone then picks.
  const listMics = (): MicInput[] => {
    try {
      return deps.microphones.list();
    } catch {
      return [];
    }
  };
  const isRunning = (): boolean =>
    snap.state === 'starting' || snap.state === 'live' || snap.state === 'offline';
  const enqueue = (task: () => Promise<void>): Promise<void> => {
    // A disposed controller runs nothing more, including tasks already waiting on the chain.
    const result = chain.then(() => (disposed ? undefined : task()));
    chain = result.catch(() => undefined);
    return result;
  };
  // A lifecycle action: supersedes the ones before it, then runs after them.
  const lifecycle = (task: (mine: number) => Promise<void>): Promise<void> => {
    const mine = ++epoch;
    return enqueue(() => task(mine));
  };

  // The one gate for work that continues after an await. `e` is the epoch the work started under; once a newer action
  // (pause, stop, control change, restart, setListening) has run, the work is stale and must do nothing. Every state
  // write and every follow-up call after an await goes through `current` or `commit`.
  const current = (e: number): boolean => !disposed && e === epoch;
  const commit = (e: number, patch: Partial<CaptionsSnapshot>): boolean => {
    if (!current(e)) return false;
    set(patch);
    return true;
  };

  // Every selected language needs a ready STT model, and the VAD must be ready too.
  const modelsReady = (): boolean => {
    const manifest = models.manifest();
    const statuses = models.statuses();
    const ready = (id: string) => statuses.some((s) => s.id === id && s.state === 'ready');
    const vad = manifest.some((m) => m.purpose === 'vad' && ready(m.id));
    const stt = snap.listening.every((lang) =>
      manifest.some((m) => m.purpose === 'stt' && ready(m.id) && m.languages.includes(lang)),
    );
    return vad && snap.listening.length > 0 && stt;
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

  // Never rejects: a failing engine.stop() comes back as its message, for the caller to report once it knows it is still
  // the current action. The engine counts as stopped either way.
  const stopEngine = async (): Promise<string | null> => {
    generation += 1;
    const current = engine;
    engine = null;
    if (current === null) return null;
    try {
      await current.stop();
      return null;
    } catch (error) {
      return errorText(error);
    }
  };

  // Another phone holds control (or took it while we were sending): stop, tell nobody, the server already paused.
  const handOver = async (): Promise<void> => {
    epoch += 1;
    pending = null;
    serverLive = false;
    clearQueue();
    set({ state: 'paused', pausedBy: 'handedOver', ticker: null, queued: 0, error: null });
    const failure = await stopEngine();
    if (failure !== null) set({ error: failure });
  };

  // Called on any hub failure. Returns true when it was a refusal we handled.
  const onRefused = async (error: unknown, e: number): Promise<boolean> => {
    if (isHubRefusal(error, HUB_REFUSALS.notInControl)) {
      if (current(e)) await handOver();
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
      commit(e, {
        state: isRunning() ? 'offline' : snap.state,
        error: HUB_REFUSALS.notPresenting,
      });
      return true;
    }
    return false;
  };

  const setCaptions = async (u: CaptionsUpdate): Promise<void> => {
    const deckId = deps.deckId();
    if (deckId === null) throw new Error(HUB_REFUSALS.notPresenting);
    await hub.invoke<CaptionsStateSummary>(HUB_METHODS.setCaptions, deckId, u);
  };

  // Sends the newest unacknowledged SetCaptions. True when there is nothing left to send. A failure keeps `pending`
  // for the next reconnect. While the hub is down it does not even try, and says nothing: the rejoin sends it.
  const flushPending = async (e: number): Promise<boolean> => {
    if (!control.mine) {
      pending = null;
      return true;
    }
    const u = pending;
    if (u === null) return true;
    if (!connected) return false;
    try {
      await setCaptions(u);
    } catch (error) {
      if (!current(e)) return false;
      if (!(await onRefused(error, e))) commit(e, { error: errorText(error) });
      return false;
    }
    serverLive = u.state === 'live';
    if (pending === u) pending = null;
    rejoinTried = false;
    return true;
  };

  const send = async (segment: CaptionSegment): Promise<void> => {
    const deckId = deps.deckId();
    if (deckId === null) throw new Error(HUB_REFUSALS.notPresenting);
    await hub.invoke(HUB_METHODS.sendCaption, deckId, segment);
  };

  const prune = () => {
    const cutoff = deps.now() - QUEUE_WINDOW_MS;
    queue = queue.filter((s) => s.heardAtMs >= cutoff);
    set({ queued: queue.length });
  };

  // The queued finals heard in the last 30 s, in order (D5). Each leaves the queue only once its send succeeded, so a
  // failed send keeps that line and every later one. A bad_caption line is dropped: it will never be accepted.
  // `mayRecover` is false when the caller has already spent its one recovery.
  const flushQueue = async (e: number, mayRecover = true): Promise<boolean> => {
    prune();
    let recovered = !mayRecover;
    while (queue.length > 0) {
      const segment = queue[0];
      try {
        await send(segment);
      } catch (error) {
        if (!current(e)) return false;
        if (isHubRefusal(error, HUB_REFUSALS.badCaption)) {
          queue.shift();
          set({ queued: queue.length });
          continue;
        }
        if (isHubRefusal(error, HUB_REFUSALS.captionsNotLive)) {
          if (!recovered && connected && isRunning()) {
            // The server lost the room's state: send Live and go on with the queue, once per flush. A second refusal
            // stops and reports.
            recovered = true;
            set({ state: 'offline' });
            pending = update('live', null);
            if (!(await flushPending(e))) return false;
            if (!current(e)) return false;
            continue;
          }
          commit(e, { state: 'offline', error: HUB_REFUSALS.captionsNotLive });
        } else if (!(await onRefused(error, e))) {
          commit(e, { state: 'offline', error: errorText(error) });
        }
        return false;
      }
      // Disposed while the send was out: nothing more is written.
      if (disposed) return false;
      rejoinTried = false;
      // The line is delivered: it leaves the queue whether or not a newer action superseded this delivery, so it is
      // never sent twice. Only then does the epoch decide whether to go on.
      if (queue[0] === segment) queue.shift();
      set({ queued: queue.length });
      if (!current(e)) return false;
    }
    return true;
  };

  // The server's SetCaptions (Live when running), then the queue. Back to live only when both went through.
  const deliver = async (e: number, mayRecover = true): Promise<boolean> => {
    if (!control.mine) return true;
    if (!current(e)) return false;
    if (isRunning()) pending = update('live', null);
    if (!(await flushPending(e))) return false;
    if (!current(e)) return false;
    if (isRunning()) {
      if (!(await flushQueue(e, mayRecover))) return false;
      if (!commit(e, { state: 'live', error: null })) return false;
    }
    return true;
  };

  // The server says captions are not live (it lost the room's state): send Live and the queue again, once.
  const retryOnce = async (segment: CaptionSegment | null, e: number): Promise<void> => {
    if (!current(e)) return;
    if (segment !== null) {
      queue.push(segment);
      set({ queued: queue.length });
    }
    set({ state: 'offline' });
    await deliver(e, false);
  };

  const handleLine = (line: HeardLine, gen: number) => {
    if (gen !== generation) return;
    const seq = line.seq + seqBase;
    maxSeq = Math.max(maxSeq, seq);
    if (line.kind === 'final') {
      set({
        heard: [...snap.heard, { seq, lang: line.lang, text: line.text }].slice(-HEARD_LINES),
        ticker: null,
      });
    } else {
      set({ ticker: line.text });
    }
    const token = discards;
    const segment: CaptionSegment = {
      seq,
      kind: line.kind,
      lang: line.lang,
      slide: hub.slide(),
      heardAtMs: line.heardAtMs,
      sttMs: line.sttMs,
      text: line.text,
      sttModel: line.modelId,
      confidence: line.confidence,
    };
    // The epoch is taken now, when the line is scheduled: an action that comes after it supersedes it.
    const e = epoch;
    void enqueue(async () => {
      if (token !== discards || !control.mine) return;
      if (!current(e)) {
        // Superseded before it ran (a restart keeps a final; a pause, stop or hand-over has dropped it).
        if (line.kind === 'final') {
          queue.push(segment);
          prune();
        }
        return;
      }
      const reachable = snap.state === 'live' && connected && pending === null;
      const behind = queue.length > 0;
      if (!reachable || behind) {
        // Offline, Live not acknowledged yet, or older lines still waiting: finals queue (so order holds) and partials
        // are dropped (see `queue`). When the hub is reachable the queue is flushed at once, oldest first.
        if (line.kind === 'final') {
          queue.push(segment);
          prune();
          if (reachable) await flushQueue(e);
        }
        return;
      }
      try {
        await send(segment);
        rejoinTried = false;
      } catch (error) {
        // Disposed: terminal, so the line is not queued and nobody is told.
        if (disposed) return;
        if (!current(e)) {
          // Superseded while the send was out. A restart keeps the line; a pause, stop or hand-over has dropped it.
          if (line.kind === 'final' && token === discards && control.mine) {
            queue.push(segment);
            prune();
          }
          return;
        }
        if (isHubRefusal(error, HUB_REFUSALS.captionsNotLive)) {
          await retryOnce(line.kind === 'final' ? segment : null, e);
        } else if (isHubRefusal(error, HUB_REFUSALS.badCaption)) {
          // This line is bad; the next may not be.
        } else if (await onRefused(error, e)) {
          if (line.kind === 'final' && isRunning() && token === discards) {
            queue.push(segment);
            prune();
          }
        } else {
          if (line.kind === 'final') {
            queue.push(segment);
            prune();
          }
          commit(e, { state: 'offline', error: errorText(error) });
        }
      }
    });
  };

  // Stops the engine and releases the mic at once, then tells the server (when the hub is back, if it is down).
  const pauseWith = (by: 'speaker' | 'leftApp'): Promise<void> => {
    if (!isRunning()) return Promise.resolve();
    set({ state: 'paused', pausedBy: by, ticker: null, queued: 0, error: null });
    clearQueue();
    pending = update('paused', by);
    const stopped = stopEngine();
    return lifecycle(async (mine) => {
      const failure = await stopped;
      if (failure !== null) commit(mine, { error: failure });
      if (current(mine)) await flushPending(mine);
    });
  };

  // The engine would not start. The server hears Off if it was Live, and a Live that was never sent is forgotten, so a
  // rejoin never sends Live with no engine running.
  const failStart = async (mine: number, error: unknown): Promise<void> => {
    if (!commit(mine, { state: 'off', ticker: null, error: errorText(error) })) return;
    pending = serverLive && control.mine ? update('off', null) : null;
    if (pending !== null) await flushPending(mine);
  };

  const begin = async (mine: number): Promise<void> => {
    const stale = () => mine !== epoch;
    if (stale() || !control.mine) return;
    const wasRunning = isRunning();
    if (!modelsReady()) {
      // Nothing runs now; a restart that lost its models tells the server Off.
      if (wasRunning) pending = update('off', null);
      set({ state: 'needsSetup', pausedBy: null, ticker: null, error: null });
      if (wasRunning && !stale()) await flushPending(mine);
      return;
    }
    set({ state: connected ? 'starting' : 'offline', pausedBy: null, error: null });
    let permission = await deps.mic.check();
    // No OS prompt after a newer pause, stop or control loss.
    if (stale()) return;
    if (permission === 'undetermined') permission = await deps.mic.request();
    if (stale()) return;
    if (permission !== 'granted') {
      commit(mine, { state: 'off', mic: 'denied', error: MIC_DENIED });
      return;
    }
    commit(mine, { mic: 'granted' });
    // One engine at a time, even when start is pressed twice.
    await stopEngine();
    if (stale()) return;
    // The chosen mic when it is connected; otherwise the phone picks (the sheets say so).
    let micId: string | null = null;
    if (snap.microphone !== null) {
      const inputs = listMics();
      set({ microphones: inputs });
      micId = findMic(snap.microphone, inputs)?.id ?? null;
    }
    let created: SpeechEngine;
    try {
      created = await deps.createEngine(models, snap.listening, micId);
    } catch (error) {
      await failStart(mine, error);
      return;
    }
    if (stale()) {
      await created.stop();
      return;
    }
    // One engine at a time: every earlier action has finished, so none is running.
    seqBase = maxSeq;
    generation += 1;
    const gen = generation;
    engine = created;
    pending = update('live', null);
    try {
      // The engine listens at once, even with the hub down: lines wait in the queue until Live is sent on rejoin.
      await created.start((line) => handleLine(line, gen));
    } catch (error) {
      if (!stale()) {
        await stopEngine();
        await failStart(mine, error);
      }
      return;
    }
    if (stale()) return;
    const sent = await flushPending(mine);
    // Lines heard before a restart (or while Live was pending) go out now, before any new line is sent.
    if (sent && (await flushQueue(mine))) commit(mine, { state: 'live', error: null });
    else if (snap.state === 'starting') commit(mine, { state: 'offline' });
  };

  const run = (): Promise<void> => {
    // Say so at once, so a pause pressed straight after still finds something to pause.
    if (control.mine && modelsReady()) {
      set({ state: connected ? 'starting' : 'offline', pausedBy: null, error: null });
    }
    return lifecycle(begin);
  };

  const restartIfRunning = (): Promise<void> => {
    if (!isRunning()) return Promise.resolve();
    const stopped = stopEngine();
    return lifecycle(async (mine) => {
      const failure = await stopped;
      await begin(mine);
      if (failure !== null) commit(mine, { error: failure });
    });
  };

  let detach: (() => void) | null = null;
  const dispose = () => {
    detach?.();
    detach = null;
    if (disposed) return;
    disposed = true;
    epoch += 1;
    const disposeEpoch = epoch;
    // The only write after dispose: report a failed cleanup, unless a newer action has already moved on.
    void stopEngine().then((failure) => {
      if (failure !== null && epoch === disposeEpoch) set({ error: failure });
    });
  };
  const attach = (): (() => void) => {
    if (detach !== null) return dispose;
    const unsubscribeAppState = deps.onAppState((state) => {
      if (state === 'background') void pauseWith('leftApp');
    });
    // Reconnect (the lease fires this after each successful re-JoinPresentation): Live, or the Paused/Off we owe the
    // server, then the queued lines.
    const unsubscribeRejoined = hub.onRejoined(() => {
      const e = epoch;
      void enqueue(async () => {
        connected = true;
        await deliver(e);
      });
    });
    detach = () => {
      unsubscribeAppState();
      unsubscribeRejoined();
    };
    return dispose;
  };

  return {
    snapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start: run,
    resume: run,
    pause: () => pauseWith('speaker'),
    stop() {
      const wasOn = snap.state !== 'off' && snap.state !== 'needsSetup';
      const stopped = stopEngine();
      clearQueue();
      set({ state: 'off', pausedBy: null, heard: [], ticker: null, queued: 0, error: null });
      pending = wasOn && control.mine ? update('off', null) : null;
      return lifecycle(async (mine) => {
        const failure = await stopped;
        if (failure !== null) commit(mine, { error: failure });
        if (current(mine)) await flushPending(mine);
      });
    },
    setListening(langs) {
      set({ listening: langs });
      void restartIfRunning();
    },
    listMicrophones() {
      set({ microphones: listMics() });
    },
    setMicrophone(choice) {
      deps.microphones.save(choice);
      set({ microphone: choice });
      void restartIfRunning();
    },
    setKeepTranscript(on) {
      set({ keepTranscript: on });
      if (isRunning() && control.mine) {
        pending = update('live', null);
        const e = epoch;
        void enqueue(async () => {
          if (current(e) && isRunning()) await flushPending(e);
        });
      }
    },
    setControl(next) {
      const before = control;
      control = next;
      if (before.mine && !next.mine) {
        // The server already paused the room: no SetCaptions.
        if (isRunning() || snap.state === 'paused') {
          const stopped = handOver();
          void lifecycle(() => stopped);
        }
      } else if (!before.mine && next.mine && next.handedCaptions) {
        // Start again only when the models and the mic are ready; otherwise stay paused.
        set({ state: 'paused', pausedBy: 'handedOver' });
        const mine = epoch;
        void (async () => {
          try {
            if (!modelsReady() || (await deps.mic.check()) !== 'granted') return;
            if (current(mine)) await run();
          } catch (error) {
            commit(mine, { error: errorText(error) });
          }
        })();
      }
    },
    setConnected(next) {
      connected = next;
      if (!next && snap.state === 'live') set({ state: 'offline' });
    },
    attach,
    dispose,
  };
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
