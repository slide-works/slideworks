import { useEffect, useState } from 'react';
import type { AudienceEvent } from '../guest/audienceEvents';
import type { CaptionLine, CaptionsState } from './types';

// What a screen shows of the subtitles: the room's state, the last two finals, and the line still being spoken.
export type CaptionFeed = {
  state: CaptionsState | null;
  lines: CaptionLine[];
  partial: CaptionLine | null;
};

export const EMPTY_CAPTION_FEED: CaptionFeed = { state: null, lines: [], partial: null };

const VISIBLE_FINALS = 2;

// Applies one audience event to the feed; events that aren't captions leave it as it is. A final replaces the partial
// with its seq (and any older partial); a partial replaces the previous one; a state of off clears the lines, so a talk that
// turns subtitles off leaves nothing behind.
export function reduceCaptions(feed: CaptionFeed, event: AudienceEvent): CaptionFeed {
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
  const shown = feed.lines.find((line) => line.seq === event.seq);
  let lines: CaptionLine[];
  if (shown) {
    // A seq already on screen is ignored unless the final carries a higher revision, which replaces that line where it
    // is, with nothing to mark the swap (SW-1149 C4).
    if (event.revision <= shown.revision) return feed;
    lines = feed.lines.map((line) => (line.seq === event.seq ? event : line));
  } else {
    // A final whose seq isn't on screen fills in at its seq place, so a catch-up line older than a live one is kept
    // while it is among the last two, and dropped when it is older than both.
    lines = [...feed.lines, event].sort((a, b) => a.seq - b.seq).slice(-VISIBLE_FINALS);
    if (!lines.includes(event)) return feed;
  }
  const partial = feed.partial && feed.partial.seq <= event.seq ? null : feed.partial;
  return { ...feed, lines, partial };
}

export type CaptionSource = {
  subscribe: (handler: (event: AudienceEvent) => void) => () => void;
  latestState: CaptionsState | null;
  // The finals the source holds for the language it shows, at most 3 by seq, so a guest who joins mid-talk starts from
  // the lines the hub sent as catch-up. Optional: the owner's screens bring their own catch-up.
  latestLines?: CaptionLine[];
  // The language the source shows. When it changes the feed starts again from the source, so the lines of the new
  // language aren't shadowed by the old language's lines with the same seqs. Optional: the owner's screens have none.
  languageKey?: string | null;
};

const withLines = (from: CaptionFeed, source: CaptionSource): CaptionFeed =>
  (source.latestLines ?? []).reduce(reduceCaptions, from);

// The feed of a source. It starts from source.latestState and source.latestLines, so a guest who joins mid-talk sees the
// current state and the last lines at once;
// the owner's screens pass latestState null and bring their own catch-up.
export function useCaptionFeed(source: CaptionSource): CaptionFeed {
  const fresh = (from: CaptionSource): CaptionFeed =>
    withLines({ ...EMPTY_CAPTION_FEED, state: from.latestState }, from);
  const [feed, setFeed] = useState<CaptionFeed>(() => fresh(source));
  // A different source starts the feed again from what it holds, which is nothing when its latestState is null.
  const [seenSource, setSeenSource] = useState(source);
  const [seenKey, setSeenKey] = useState(source.languageKey);
  if (seenSource !== source || seenKey !== source.languageKey) {
    setSeenSource(source);
    setSeenKey(source.languageKey);
    setFeed(fresh(source));
  }
  useEffect(() => {
    let active = true;
    // How many states the source has delivered since subscribing.
    let delivered = 0;
    // How many events of any kind it has delivered since subscribing.
    let deliveredAny = 0;
    const unsubscribe = source.subscribe((event) => {
      deliveredAny += 1;
      if (event.type === 'captionsState') delivered += 1;
      setFeed((current) => reduceCaptions(current, event));
    });
    // A state that arrived between the first render and this subscribe is only on the source: take it, once this
    // effect has finished (a state set inside it would cascade renders), unless a newer one came through subscribe by then.
    const latest = source.latestState;
    if (latest)
      queueMicrotask(() => {
        if (active && delivered === 0)
          setFeed((current) =>
            current.state === latest ? current : reduceCaptions(current, latest),
          );
      });
    // Lines that arrived in that gap are only on the source too; reducing them again is harmless, so only an event that
    // came through subscribe (which may be newer, or an off) stops it.
    if (source.latestLines?.length)
      queueMicrotask(() => {
        if (active && deliveredAny === 0) setFeed((current) => withLines(current, source));
      });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [source]);
  return feed;
}
