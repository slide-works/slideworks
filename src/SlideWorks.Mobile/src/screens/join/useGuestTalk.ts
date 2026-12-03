import { ApiError } from '@slideworks/core/client';
import { getJoin, isGuestId, type JoinSummary } from '@slideworks/core/guest';
import type { RelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import type { AudienceStateSummary } from '@slideworks/core/realtime/shapes';
import { useEffect, useState } from 'react';
import { useGuestConnectionHandle } from '../../guest/GuestConnectionContext';
import type { GuestConnectionStatus } from '../../guest/guestConnection.types';
import { useAppRuntime } from '../../platform/appRuntime';
import { isJoinRefusal, type JoinRefusal } from './refusals';

export type GuestTalk =
  | { status: 'joining' }
  | { status: 'refused'; refusal: JoinRefusal }
  | { status: 'joined'; view: JoinSummary; state: AudienceStateSummary; offline: boolean }
  | { status: 'failed'; error: unknown };

// The hub's refusal of JoinAudience ends "HubException: <code>" (as useAudience.ts reads it on the web).
function hubRefusal(error: unknown): JoinRefusal | null {
  if (!(error instanceof Error)) return null;
  const code = /HubException: (\w+)$/.exec(error.message)?.[1];
  return isJoinRefusal(code) ? code : null;
}

const isState = (event: RelayedEvent): event is AudienceStateSummary & RelayedEvent =>
  event.type === 'audienceState';

// Joins the talk with that code as a guest of origin (contract K7) and follows its slide over the deck hub (K3). The
// join comes first: an id the server issues is stored for that origin before the hub connection is built, because the
// connection reads the guest id once, when it is built. The guest id goes only to origin, and never the bearer.
export function useGuestTalk(origin: string, code: string): GuestTalk {
  const { guests } = useAppRuntime();
  const connection = useGuestConnectionHandle();
  const [talk, setTalk] = useState<GuestTalk>({ status: 'joining' });

  useEffect(() => {
    let active = true;
    const cleanups: (() => void)[] = [];
    setTalk({ status: 'joining' });

    const joined = (view: JoinSummary, state: AudienceStateSummary, offline = false) =>
      active && setTalk({ status: 'joined', view, state, offline });

    async function run() {
      let view: JoinSummary;
      try {
        const result = await getJoin(origin, code);
        view = result.view;
        if (result.issuedGuestId !== null && isGuestId(result.issuedGuestId))
          guests.remember(origin, result.issuedGuestId);
      } catch (error) {
        if (!active) return;
        if (error instanceof ApiError && isJoinRefusal(error.code))
          setTalk({ status: 'refused', refusal: error.code });
        else setTalk({ status: 'failed', error });
        return;
      }
      if (!active) return;
      connection.setView(view);

      // Seqs only rise; a state with the held seq and another phase (the lobby going live) is not a repeat.
      let held = view.state;
      joined(view, held);
      if (held.phase === 'ended') return;

      // Set when a push is applied while a JoinAudience call is in flight: the answer was read before it, so it is the
      // older one (as useAudience.ts on the web does).
      let pushedSinceJoin = false;
      const land = (next: AudienceStateSummary) => {
        held = next;
        joined(view, next);
        if (next.phase === 'ended') connection.stop();
      };
      const join = async () => {
        pushedSinceJoin = false;
        try {
          const answer = (await connection.join(code)) as AudienceStateSummary;
          // The answer is where the guest lands, whatever its seq (the server may have restarted), unless a state was
          // pushed meanwhile that is at least as new.
          // Ended is terminal for this join: an answer read before it must not show the talk live again.
          if (held.phase === 'ended') return;
          if (pushedSinceJoin && answer.seq <= held.seq) return;
          land(answer);
        } catch (error) {
          if (!active) return;
          const refusal = hubRefusal(error);
          if (refusal) setTalk({ status: 'refused', refusal });
          else if (error instanceof Error && error.message.includes('HubException:'))
            setTalk({ status: 'failed', error });
          // Anything else is the connection's own failure, which its status handler deals with.
        }
      };

      cleanups.push(
        connection.onEvent((event) => {
          if (!active) return;
          if (event.type === 'audienceEnded') {
            pushedSinceJoin = true;
            land({ ...held, phase: 'ended', current: null });
          } else if (isState(event)) {
            if (event.seq < held.seq || (event.seq === held.seq && event.phase === held.phase))
              return;
            pushedSinceJoin = true;
            land(event);
          }
        }),
      );
      // A reconnect's restore joined again: its answer is where the guest lands, whatever its seq.
      cleanups.push(
        connection.onRestored((answer) => {
          if (active && held.phase !== 'ended') land(answer as AudienceStateSummary);
        }),
      );
      let previous: GuestConnectionStatus = connection.status;
      cleanups.push(
        connection.onStatus((status) => {
          const wasReconnecting = previous === 'reconnecting';
          previous = status;
          if (!active) return;
          // The connection restores the join itself (C10); the screen only drops its offline note.
          if (status === 'live' && wasReconnecting) joined(view, held);
          else if ((status === 'reconnecting' || status === 'closed') && held.phase !== 'ended')
            joined(view, held, true);
        }),
      );

      await join();
    }

    void run();
    return () => {
      active = false;
      for (const cleanup of cleanups) cleanup();
    };
  }, [origin, code, guests, connection]);

  return talk;
}
