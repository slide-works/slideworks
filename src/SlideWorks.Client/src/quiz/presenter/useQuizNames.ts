import { useCallback, useEffect, useRef, useState } from 'react';
import { useDeckConnection } from '../../realtime/useDeckConnection';
import { getQuizPlayers } from '../api';
import type { QuizPlayerList } from '../types';
import { within } from './within';

// A number that changes does not read the names more often than this.
const GAP_MS = 2000;
// A name changed by its guest after it has left the wall changes nothing in the view, so the names are read this often.
const REFRESH_MS = 15_000;
// A failed read is tried again after these, and then at the last of them.
const RETRY_DELAYS_MS: readonly number[] = [2000, 5000, 15000];

// The names as they were held, with what a new read says of them: a player keeps their place when their name changes,
// newcomers go on top (the read lists the newest first), and those no longer listed go.
function inPlace(held: QuizPlayerList | null, next: QuizPlayerList): QuizPlayerList {
  if (held === null) return next;
  const read = new Map(next.players.map((player) => [player.player, player]));
  const known = new Set(held.players.map((player) => player.player));
  return {
    players: [
      ...next.players.filter((player) => !known.has(player.player)),
      ...held.players.flatMap((player) => read.get(player.player) ?? []),
    ],
    more: next.more,
  };
}

// The quiz's names, for the panel and the phone remote, while their list is shown. Read on mounting and when `count`
// (the players with a name) or `wall` (the newest names, which a guest's new name changes) does, at most every 2 s;
// otherwise every 15 s, and at once on a reconnect. `reread` reads at once, after a name is taken away.
export function useQuizNames(deckId: string, slide: number, count: number, wall: string) {
  const connection = useDeckConnection();
  const [list, setList] = useState<QuizPlayerList | null>(null);
  // How many reads have ended, and how many of the latest failed: each end plans the next read.
  const [ended, setEnded] = useState({ reads: 0, failures: 0 });
  const readAt = useRef<number | null>(null);
  // Reads are numbered, so an answer overtaken by a later one is dropped.
  const sent = useRef(0);
  const answered = useRef(0);

  const reread = useCallback(() => {
    readAt.current = performance.now();
    const turn = ++sent.current;
    const overtaken = () => turn < answered.current;
    within(() => getQuizPlayers(deckId, slide)).then(
      (next) => {
        if (overtaken()) return;
        answered.current = turn;
        setEnded(({ reads }) => ({ reads: reads + 1, failures: 0 }));
        setList((held) => inPlace(held, next));
      },
      () => {
        if (overtaken()) return;
        answered.current = turn;
        setEnded(({ reads, failures }) => ({ reads: reads + 1, failures: failures + 1 }));
      },
    );
  }, [deckId, slide]);

  useEffect(() => {
    const wait =
      readAt.current === null ? 0 : Math.max(0, readAt.current + GAP_MS - performance.now());
    const timer = setTimeout(reread, wait);
    return () => clearTimeout(timer);
  }, [count, wall, reread]);

  useEffect(() => {
    const { reads, failures } = ended;
    if (reads === 0) return;
    const wait =
      failures === 0 ? REFRESH_MS : RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length) - 1];
    const timer = setTimeout(reread, wait);
    return () => clearTimeout(timer);
  }, [ended, reread]);

  // onUp is also called at once when the connection is already up, so only one that follows a drop reads.
  useEffect(() => {
    let dropped = false;
    const stopDown = connection.onDown(() => {
      dropped = true;
    });
    const stopUp = connection.onUp(() => {
      if (!dropped) return;
      dropped = false;
      reread();
    });
    return () => {
      stopDown();
      stopUp();
    };
  }, [connection, reread]);

  return { list, failed: ended.failures > 0, reread };
}
