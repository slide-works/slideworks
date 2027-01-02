import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { JoinView, LookChangeRequest } from '../api/types';
import type { CaptionsState } from '../captions/types';
import { AUDIENCE_EVENT_METHOD, isAudienceEvent } from '../guest/audienceEvents';
import { useDeckConnection } from '../realtime/useDeckConnection';
import type { ReadingInCount } from '../guest/audienceEvents';
import { countUse } from '../usage/usage';
import { acceptJoinedCount } from './joinedRevision';
import type { LiveView } from './liveView';

// The live session for one deck (SW-5 J6). liveView is null for anyone who is not the deck's owner: only the owner may
// read or change the session, so the live chip is drawn only when it is set. The caller only says the viewer may be the
// owner (initial is set); the live session confirms it, so ownership is decided in this hook alone.
export interface LiveSession {
  live: boolean;
  liveView: LiveView | null;
  joinedCount: number;
  // The room's latest captionsState (the one WatchAudience sends on joining, then each change); null until one arrives.
  captions: CaptionsState | null;
  // Guests connected now by the language they read (SW-886 K11); null while translations are off or the deck is not live.
  readingIn: ReadingInCount[] | null;
  // The message for the last failed Go live, End, join bar change or read; null when nothing failed.
  error: string | null;
  goLive(): Promise<void>;
  end(): Promise<void>;
  setJoinBar(on: boolean): Promise<void>;
  // Turns the subtitles on the big screen on or off, through PUT look; true when the change was made.
  setCaptions(on: boolean): Promise<boolean>;
  // Sets the language the big screen shows the subtitles in (null: as heard), through PUT look.
  setCaptionsLanguage(language: string | null): Promise<void>;
  // Reads the live session again; the chip's Retry after a failed first read.
  retry(): Promise<void>;
  // Shows a failure from outside the hook (the publisher's), through the same error.
  reportError(message: string): void;
  // Takes that message away again, where it is still the one shown; any other stays.
  clearError(message: string): void;
}

// The session of someone who is not the owner.
export const NO_LIVE_SESSION: LiveSession = {
  live: false,
  liveView: null,
  joinedCount: 0,
  captions: null,
  readingIn: null,
  error: null,
  goLive: () => Promise.resolve(),
  end: () => Promise.resolve(),
  setJoinBar: () => Promise.resolve(),
  setCaptions: () => Promise.resolve(false),
  setCaptionsLanguage: () => Promise.resolve(),
  retry: () => Promise.resolve(),
  reportError: () => undefined,
  clearError: () => undefined,
};

// The view a page starts from, for the deck's join, until GET /live confirms the owner: live when the deck is live.
export function idleLiveView(join: JoinView): LiveView {
  return {
    sessionId: join.live ? fixtureSessionId(join.code) : null,
    code: join.code,
    codeLabel: join.codeLabel,
    joinUrl: join.joinUrl,
    hostLabel: join.hostLabel,
    live: join.live,
    joinedCount: 0,
    joinBar: false,
    captions: false,
    screenCaptions: { language: null, languages: [] },
    readingIn: null,
  };
}

function fixtureSessionId(code: string): string {
  return `fixture-${code}`;
}

const liveUrl = (deckId: string) => `/api/decks/${encodeURIComponent(deckId)}/live`;

const READ_FAILED = 'Could not read the live session.';
const WATCH_FAILED = 'Could not follow who has joined.';

// The live session for one deck, for the deck's owner (SW-5 J2, J4, J6). initial is set when the viewer may be the owner
// and null for anyone else. For a possible owner it reads GET /live: 200 makes them the owner (liveView is set and the
// chip is drawn), 403 or 404 means they are not. It reads again when initial.live changes, which is how a liveChanged
// event (the deck ended from another window) reaches the owner, and it follows the joined count with WatchAudience on
// the page's shared deck connection.
export function useLiveSession(deckId: string, initial: LiveView | null): LiveSession {
  const mayOwn = initial !== null && deckId !== '';
  const joinLive = initial?.live;
  const [liveView, setLiveView] = useState<LiveView | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Room state belongs to the deck it was read for; another deck starts with none.
  const [heldCaptions, setHeldCaptions] = useState<{ deckId: string; state: CaptionsState | null }>(
    {
      deckId,
      state: null,
    },
  );
  const captions = heldCaptions.deckId === deckId ? heldCaptions.state : null;
  const setCaptionsState = useCallback(
    (state: CaptionsState | null) => setHeldCaptions({ deckId, state }),
    [deckId],
  );
  // True while the last read failed with something other than "not the owner", so Go live is not known to be missing.
  const [readFailed, setReadFailed] = useState(false);
  const connection = useDeckConnection();
  // Latest wins: a slow read never lands over a newer answer or a Go live.
  const latest = useRef(0);

  const read = useCallback((): Promise<void> => {
    if (!mayOwn) return Promise.resolve();
    const seq = ++latest.current;
    return api.get<LiveView>(liveUrl(deckId)).then(
      (view) => {
        if (seq !== latest.current) return;
        setLiveView(view);
        // A read that finds the deck not live: nothing a past session said about the subtitles holds.
        if (!view.live) setCaptionsState(null);
        setReadFailed(false);
        setError(null);
      },
      (failure: unknown) => {
        if (seq !== latest.current) return;
        if (failure instanceof ApiError && (failure.status === 403 || failure.status === 404)) {
          setLiveView(null);
          setReadFailed(false);
        } else {
          setReadFailed(true);
          setError(READ_FAILED);
        }
      },
    );
  }, [deckId, mayOwn, setCaptionsState]);

  useEffect(() => {
    void read();
    return () => {
      latest.current += 1;
    };
  }, [read, joinLive]);

  const isOwner = mayOwn && liveView !== null;
  useEffect(() => {
    if (!mayOwn) return;
    // The highest joined-count revision shown for this deck: a count that was read earlier but arrived later is dropped.
    let highestRevision = 0;
    const stopListening = connection.on(AUDIENCE_EVENT_METHOD, (event: unknown) => {
      if (isAudienceEvent(event) && event.type === 'joinedCount') {
        const accepted = acceptJoinedCount(highestRevision, event);
        if (accepted === null) return;
        highestRevision = accepted;
        const { count } = event;
        setLiveView((view) => view && { ...view, joinedCount: count });
      } else if (isAudienceEvent(event) && event.type === 'readingIn') {
        const { counts } = event;
        setLiveView((view) => view && { ...view, readingIn: counts });
      } else if (isAudienceEvent(event) && event.type === 'captionsState') {
        // A room that isn't off always names its speaker (L2); an event that doesn't is malformed, not a state to guess.
        if (event.state !== 'off' && event.speakerName === null) return;
        setCaptionsState(event);
      }
    });
    // Each time the connection is up: the server forgets a dead connection's groups. The first time is covered by the
    // read above; after a reconnect, read again, so a count that changed while offline (or a first read that failed)
    // is not left stale.
    let first = true;
    const stopUp = connection.onUp(() => {
      if (first) first = false;
      else {
        // A reconnect: the server forgot this connection's groups and an off room sends no catch-up, so forget what
        // the last connection said and let the watch below bring the room's current state.
        setCaptionsState(null);
        if (isOwner || readFailed) void read();
      }
      if (isOwner) connection.invoke('WatchAudience', deckId).catch(() => setError(WATCH_FAILED));
    });
    return () => {
      stopListening();
      stopUp();
    };
  }, [connection, deckId, mayOwn, isOwner, readFailed, read, setCaptionsState]);

  // Runs one call: clears the last error, and sets failure when it fails. A newer read must not land over its result.
  const run = useCallback(async (call: () => Promise<void>, failure: string) => {
    setError(null);
    try {
      await call();
    } catch {
      setError(failure);
    }
  }, []);

  const goLive = useCallback(
    () =>
      run(async () => {
        const view = await api.post<LiveView>(liveUrl(deckId));
        countUse('talk.started');
        latest.current += 1;
        setCaptionsState(null);
        setLiveView(view);
      }, 'Could not go live.'),
    [deckId, run, setCaptionsState],
  );
  const end = useCallback(
    () =>
      run(async () => {
        await api.del<void>(liveUrl(deckId));
        latest.current += 1;
        setCaptionsState(null);
        setLiveView(
          (view) =>
            view && { ...view, sessionId: null, live: false, joinedCount: 0, readingIn: null },
        );
      }, 'Could not end the live session.'),
    [deckId, run, setCaptionsState],
  );
  const setJoinBar = useCallback(
    (on: boolean) =>
      run(async () => {
        const body: LookChangeRequest = { chrome: { joinBar: on } };
        await api.put(`/api/decks/${encodeURIComponent(deckId)}/look`, body);
        setLiveView((view) => view && { ...view, joinBar: on });
      }, 'Could not change the join bar.'),
    [deckId, run],
  );

  const setCaptions = useCallback(
    async (on: boolean) => {
      let changed = false;
      await run(async () => {
        const body: LookChangeRequest = { chrome: { captions: on } };
        await api.put(`/api/decks/${encodeURIComponent(deckId)}/look`, body);
        setLiveView((view) => view && { ...view, captions: on });
        changed = true;
      }, 'Could not change the captions.');
      return changed;
    },
    [deckId, run],
  );

  const setCaptionsLanguage = useCallback(
    (language: string | null) =>
      run(async () => {
        const body: LookChangeRequest = { chrome: { captionsLanguage: language } };
        await api.put(`/api/decks/${encodeURIComponent(deckId)}/look`, body);
        setLiveView(
          (view) => view && { ...view, screenCaptions: { ...view.screenCaptions, language } },
        );
      }, 'Could not change the captions language.'),
    [deckId, run],
  );

  const reportError = setError;
  const clearError = useCallback(
    (message: string) => setError((shown) => (shown === message ? null : shown)),
    [],
  );

  // A failed first read: no live view yet, so carry the error for the chip's error slot and Retry.
  if (mayOwn && liveView === null && readFailed)
    return { ...NO_LIVE_SESSION, error, retry: read, reportError, clearError };
  if (!mayOwn || liveView === null) return NO_LIVE_SESSION;
  return {
    live: liveView.live,
    liveView,
    joinedCount: liveView.joinedCount,
    // Only a live deck has a room to show.
    captions: liveView.live ? captions : null,
    readingIn: liveView.readingIn,
    error,
    goLive,
    end,
    setJoinBar,
    setCaptions,
    setCaptionsLanguage,
    retry: read,
    reportError,
    clearError,
  };
}
