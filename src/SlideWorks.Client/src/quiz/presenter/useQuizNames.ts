import { useCallback, useEffect, useRef, useState } from 'react';
import { getQuizPlayers } from '../api';
import type { QuizPlayerList } from '../types';

// A number that changes does not read the names more often than this.
const GAP_MS = 2000;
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

// The quiz's names, for the panel and the phone remote. Read on mounting and when `count` (the players with a name)
// changes, at most every 2 s; a failed read is tried again a few times. `reread` reads at once, after a name is taken
// away, which changes no number.
export function useQuizNames(deckId: string, slide: number, count: number) {
  const [list, setList] = useState<QuizPlayerList | null>(null);
  const [failures, setFailures] = useState(0);
  const readAt = useRef<number | null>(null);
  // Reads are numbered, so an answer overtaken by a later one is dropped.
  const sent = useRef(0);
  const answered = useRef(0);

  const reread = useCallback(() => {
    readAt.current = performance.now();
    const turn = ++sent.current;
    const overtaken = () => turn < answered.current;
    getQuizPlayers(deckId, slide).then(
      (next) => {
        if (overtaken()) return;
        answered.current = turn;
        setFailures(0);
        setList((held) => inPlace(held, next));
      },
      () => {
        if (overtaken()) return;
        answered.current = turn;
        setFailures((n) => n + 1);
      },
    );
  }, [deckId, slide]);

  useEffect(() => {
    const wait =
      readAt.current === null ? 0 : Math.max(0, readAt.current + GAP_MS - performance.now());
    const timer = setTimeout(reread, wait);
    return () => clearTimeout(timer);
  }, [count, reread]);

  useEffect(() => {
    if (failures === 0 || failures > RETRY_DELAYS_MS.length) return;
    const timer = setTimeout(reread, RETRY_DELAYS_MS[failures - 1]);
    return () => clearTimeout(timer);
  }, [failures, reread]);

  return { list, failed: failures > 0, reread };
}
