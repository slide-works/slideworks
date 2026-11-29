import type { ControlTaken, PresentationControl } from '@slideworks/core/liveSpeech/control';
import { HUB_EVENTS, HUB_METHODS } from '@slideworks/core/liveSpeech/hubNames';
import { createHubConnection, type HubConnectionOptions } from '@slideworks/core/realtime/hub';
import type { SessionStore } from '../session/sessionStore';
import type { ReadingInCount, SpeakerControl, SpeakerState } from './types';

// The one bearer connection of a speaker's phone (D15, D41): joins the deck's presentation as a phone over the deck hub,
// as the web's phone remote does (SlideWorks.Client/src/presentation/usePresentation.ts), rejoins after every
// reconnect, takes control once after the first join, and reports the state, the control and the reading-in counts the
// server sends. A refused join (the deck isn't the person's, or is gone) is final.

export type SpeakerConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'refused';

export type SpeakerListener = {
  status(status: SpeakerConnectionStatus): void;
  state(state: SpeakerState): void;
  control(control: SpeakerControl): void;
  reading(reading: ReadingInCount[]): void;
  // The deck changed (deckChanged, liveChanged), or its events were joined again: re-read the presenter view.
  deckChanged(): void;
};

export type SpeakerTarget = {
  deckId: string;
  clientId: string;
  label: string;
  timeZone: string;
};

export type SpeakerConnection = {
  stop(): void;
  invoke<T>(method: string, ...args: unknown[]): Promise<T>;
  onRejoined(listener: () => void): () => void;
  rejoin(): Promise<void>;
  // The 1-based slide the server last sent; 1 before the first state.
  slide(): number;
  // Sends UpdatePresentation or SetTimer and applies the state the server answers. A refusal (not_in_control, not
  // presenting, a dropped connection) changes nothing: the screen shows what the server last sent.
  update(change: Record<string, unknown>): Promise<void>;
  timer(command: 'pause' | 'resume'): Promise<void>;
  takeControl(): Promise<void>;
};

// HttpTransportType.WebSockets, as the web's deck connection uses (the app doesn't depend on @microsoft/signalr).
const WEB_SOCKETS = 1 as HubConnectionOptions['transport'];
// The web's deck connection delays (SlideWorks.Client/src/realtime/useDeckConnection.ts): keep trying, at most every 30 s.
export const RETRY_DELAYS_MS: readonly number[] = [0, 2000, 5000, 10000, 30000];
const STATE_EVENT = 'presentationState';
const DECK_EVENT = 'deckEvent';
const AUDIENCE_EVENT = 'audienceEvent';
// DeckHub.DECK_NOT_FOUND (src/SlideWorks.WebApi/Realtime/DeckHub.cs), as the SignalR client reports a refused join.
const REFUSED = 'HubException: Deck not found';

// The web's rule (P1, usePresentation.ts): a state for another deck, or one older than the last applied, is dropped.
// A join answer can arrive after a newer event, and a rejoin after a reconnect answers with the state it already had.
function newer(next: SpeakerState, last: SpeakerState | null): boolean {
  return last === null || next.epoch !== last.epoch || next.seq > last.seq;
}

const retryDelay = (attempt: number) =>
  RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];

export function isRefusal(error: unknown): boolean {
  return error instanceof Error && error.message.endsWith(REFUSED);
}

// The secret goes only to the server the person signed in to: the hub URL is apiOrigin(), and the secret is the one
// bound to that origin.
export function bearerFor(session: SessionStore, apiOrigin: () => string): () => string | null {
  return () => session.secretFor(apiOrigin());
}

// Opens the connection and joins; stop() leaves and closes it.
export function connectSpeaker(
  target: SpeakerTarget,
  secret: () => string | null,
  listener: SpeakerListener,
): SpeakerConnection {
  const connection = createHubConnection({
    auth: { kind: 'bearer', secret },
    transport: WEB_SOCKETS,
    nextRetryDelayMs: retryDelay,
  });
  const rejoined = new Set<() => void>();
  let gone = false;
  let refused = false;
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  let joinTimer: ReturnType<typeof setTimeout> | undefined;
  let up = false;
  let joinedOnce = false;
  let failures = 0;
  let latestJoin = 0;
  let last: SpeakerState | null = null;
  // Whether the take that made this phone the holder found subtitles running on another phone.
  let handed = false;
  // Counts the presentationControl events applied, and keeps the last, so a take answered after a newer event from
  // another phone can't overwrite it with the control it saw when it was sent.
  let controlRevision = 0;
  let lastControl: PresentationControl | null = null;

  const report = (status: SpeakerConnectionStatus) => {
    if (!gone && !refused) listener.status(status);
  };

  const apply = (state: SpeakerState) => {
    if (gone || refused || state.deckId !== target.deckId || !newer(state, last)) return;
    last = state;
    listener.state(state);
  };

  const applyControl = (control: PresentationControl) => {
    if (gone || control.deckId !== target.deckId) return;
    lastControl = control;
    const mine = control.clientId === target.clientId;
    if (!mine) handed = false;
    listener.control({ mine, name: control.name, handedCaptions: mine && handed });
  };

  const takeControl = async () => {
    try {
      const sentAt = controlRevision;
      const taken = await connection.invoke<ControlTaken>(HUB_METHODS.takeControl, target.deckId);
      handed = taken.captions.state !== 'off';
      if (controlRevision === sentAt) {
        applyControl(taken.control);
      } else if (lastControl !== null) {
        // A newer presentationControl won: keep it, and only add what the take found about the subtitles.
        applyControl(lastControl);
      }
    } catch {
      // Nothing changed: the control the server last sent stands, and the banner's button is still there.
    }
  };

  // Joins the presentation; true when it joined.
  const join = async (): Promise<boolean> => {
    if (gone || refused) return false;
    clearTimeout(joinTimer);
    joinTimer = undefined;
    const thisJoin = ++latestJoin;
    try {
      const joined = await connection.invoke<{ state: SpeakerState }>(
        'JoinPresentation',
        target.deckId,
        target.clientId,
        'phone',
        target.label,
        target.timeZone,
        null,
      );
      if (gone || thisJoin !== latestJoin) return false;
      failures = 0;
      apply(joined.state);
      report('live');
    } catch (error) {
      if (gone || thisJoin !== latestJoin) return false;
      if (isRefusal(error)) {
        listener.status('refused');
        refused = true;
        void connection.stop();
        return false;
      }
      // Not a refusal: while the connection is up, try again with the web's back-off (usePresentation.ts). A
      // connection that is down joins again when it comes back.
      if (up) {
        const delay = retryDelay(failures);
        failures += 1;
        joinTimer = setTimeout(() => void join(), delay);
      }
      return false;
    }
    if (joinedOnce) {
      rejoined.forEach((notify) => notify());
    } else {
      // Once per screen mount, never on a rejoin: a reconnect keeps control on the server's side.
      joinedOnce = true;
      await takeControl();
    }
    return true;
  };

  // Everything that must be asked again each time the connection is up: the deck's events and the audience's counts.
  const watch = () => {
    void connection
      .invoke('JoinDeck', target.deckId)
      .then(() => listener.deckChanged())
      .catch(() => undefined);
    void connection.invoke('WatchAudience', target.deckId).catch(() => undefined);
  };

  const start = async (attempt: number) => {
    try {
      await connection.start();
    } catch {
      // A first connect that fails isn't covered by SignalR's automatic reconnect: try again with the same delays.
      if (gone) return;
      report('reconnecting');
      startTimer = setTimeout(() => void start(attempt + 1), retryDelay(attempt + 1));
      return;
    }
    if (gone) return;
    up = true;
    failures = 0;
    watch();
    await join();
  };

  const call = async (method: string, ...args: unknown[]) => {
    if (gone || refused) return;
    try {
      apply(await connection.invoke<SpeakerState>(method, target.deckId, ...args));
    } catch {
      // Refused (not_in_control) or failed: nothing moved, and nothing queues up for later.
    }
  };

  connection.on(STATE_EVENT, (state: SpeakerState) => apply(state));
  connection.on(HUB_EVENTS.presentationControl, (control: PresentationControl) => {
    controlRevision += 1;
    applyControl(control);
  });
  connection.on(DECK_EVENT, () => {
    if (!gone) listener.deckChanged();
  });
  // SW-886 publishes audienceEvent { type: 'readingIn', deckId, counts: ReadingInCount[] | null } to the watch group;
  // null counts mean nobody is reading.
  connection.on(
    AUDIENCE_EVENT,
    (event: { type?: string; deckId?: string; counts?: ReadingInCount[] | null }) => {
      if (gone || event?.type !== 'readingIn' || event.deckId !== target.deckId) return;
      listener.reading(event.counts ?? []);
    },
  );
  connection.onreconnecting(() => {
    up = false;
    clearTimeout(joinTimer);
    report('reconnecting');
  });
  connection.onreconnected(() => {
    up = true;
    failures = 0;
    watch();
    void join();
  });
  connection.onclose(() => {
    up = false;
    clearTimeout(joinTimer);
    if (gone || refused) return;
    // Automatic reconnect gave up (it never does with these delays) or the server closed: start again.
    report('reconnecting');
    startTimer = setTimeout(() => void start(0), retryDelay(1));
  });

  report('connecting');
  void start(0);

  return {
    stop() {
      gone = true;
      clearTimeout(startTimer);
      clearTimeout(joinTimer);
      void connection.stop();
    },
    invoke: <T>(method: string, ...args: unknown[]) => connection.invoke<T>(method, ...args),
    onRejoined(listener) {
      rejoined.add(listener);
      return () => void rejoined.delete(listener);
    },
    async rejoin() {
      await join();
    },
    slide: () => last?.slide ?? 1,
    update: (change) => call('UpdatePresentation', change),
    timer: (command) => call('SetTimer', command),
    takeControl,
  };
}
