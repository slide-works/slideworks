import { useState } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import type { CaptionLine } from '../../captions/types';

// How many finals the history keeps, newest by seq. The feed shows two; a listener who lags needs the older ones.
export const CAPTION_HISTORY = 20;

// The history after the feed's finals: each final by seq, a higher revision replacing the line. The same array comes
// back when nothing changed. The history starts again when the feed did: it has no finals (captions off), or one of its
// finals repeats a seq the history holds, at a revision it already has, with other text or language: the feed never
// delivers that, so it is a new source (a language change) sending its catch-up from the start.
export function mergeCaptionLines(history: CaptionLine[], finals: CaptionLine[]): CaptionLine[] {
  if (finals.length === 0) return history.length === 0 ? history : [];
  const bySeq = new Map(history.map((line) => [line.seq, line]));
  const restarted = finals.some((line) => {
    const held = bySeq.get(line.seq);
    return (
      held !== undefined &&
      line.revision <= held.revision &&
      (line.text !== held.text || line.lang !== held.lang)
    );
  });
  if (restarted) bySeq.clear();
  let changed = restarted;
  for (const line of finals) {
    const held = bySeq.get(line.seq);
    if (held && line.revision <= held.revision) continue;
    bySeq.set(line.seq, line);
    changed = true;
  }
  if (!changed) return history;
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq).slice(-CAPTION_HISTORY);
}

// The finals the screen has seen, by seq, up to the last 20, so the line being read is found after the feed's two
// visible finals have moved on (SW-1353).
export function useCaptionLines(feed: CaptionFeed): CaptionLine[] {
  const [history, setHistory] = useState<CaptionLine[]>(() => mergeCaptionLines([], feed.lines));
  const next = mergeCaptionLines(history, feed.lines);
  if (next !== history) setHistory(next);
  return next;
}
