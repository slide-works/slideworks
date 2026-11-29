import { useEffect, useState } from 'react';
import type { AudienceEvent } from '../guest/audienceEvents';
import type { CaptionLine, CaptionsState } from './types';

// What a screen shows of the subtitles: the room's state, the last two finals, and the line still being spoken.
export type CaptionFeed = {
  state: CaptionsState | null;
  lines: CaptionLine[];
  partial: CaptionLine | null;
};

// What a source hands its subscribers besides the wire events: captionsReset says the connection was rejoined and the
// room's state is unknown until the catch-up (if any) arrives, so the feed starts again from nothing.
export type CaptionsReset = { type: 'captionsReset' };
export type CaptionSignal = AudienceEvent | CaptionsReset;

export const EMPTY_CAPTION_FEED: CaptionFeed = { state: null, lines: [], partial: null };

const VISIBLE_FINALS = 2;

// Applies one audience event to the feed; events that aren't captions leave it as it is. A final replaces the partial
// with its seq (and any older partial); a partial replaces the previous one; a state of off clears the lines, so a talk that
// turns subtitles off leaves nothing behind.
export function reduceCaptions(feed: CaptionFeed, event: CaptionSignal): CaptionFeed {
  if (event.type === 'captionsReset') return EMPTY_CAPTION_FEED;
  if (event.type === 'captionsState') {
    return event.state === 'off'
      ? { state: event, lines: [], partial: null }
      : { ...feed, state: event };
  }
  if (event.type !== 'caption') return feed;
  const newestFinal = feed.lines.at(-1)?.seq ?? -Infinity;
  // A partial at or below the newest final's seq is its own (or an older) line, already final: ignore it.
  if (event.kind === 'partial')
    return event.seq <= newestFinal ? feed : { ...feed, partial: event };
  // A final older than the newest kept one is out of order; a repeat of the newest replaces it.
  if (event.seq < newestFinal) return feed;
  const lines = [...feed.lines.filter((line) => line.seq !== event.seq), event].slice(
    -VISIBLE_FINALS,
  );
  const partial = feed.partial && feed.partial.seq <= event.seq ? null : feed.partial;
  return { ...feed, lines, partial };
}

export type CaptionSource = {
  subscribe: (handler: (event: CaptionSignal) => void) => () => void;
  latestState: CaptionsState | null;
};

// The feed of a source. It starts from source.latestState, so a guest who joins mid-talk sees the current state at once;
// the owner's screens pass latestState null and bring their own catch-up.
export function useCaptionFeed(source: CaptionSource): CaptionFeed {
  const [feed, setFeed] = useState<CaptionFeed>(() => ({
    ...EMPTY_CAPTION_FEED,
    state: source.latestState,
  }));
  useEffect(() => {
    let active = true;
    const unsubscribe = source.subscribe((event) =>
      setFeed((current) => reduceCaptions(current, event)),
    );
    // A state that arrived between the first render and this subscribe is only on the source: take it, once this
    // effect has finished (a state set inside it would cascade renders).
    const latest = source.latestState;
    if (latest)
      queueMicrotask(() => {
        if (active)
          setFeed((current) =>
            current.state === latest ? current : reduceCaptions(current, latest),
          );
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [source]);
  return feed;
}
