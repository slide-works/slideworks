// Shared listening rules (C4, D9, D11): which caption lines are read aloud, and how the reading queue keeps up with
// the speaker. Pure and synchronous; the web speech engine and the app's native connection both feed it.

// The fields of a caption line the rules read (a structural subset of the Client's CaptionLine).
export type ListenLine = {
  seq: number;
  kind: 'partial' | 'final';
  lang: string;
  from: string;
  text: string;
  translated: boolean;
};

// One subtitle line waiting to be read: a line over MAX_CHUNK_CHARS is split at sentence ends into chunks, read in order.
export type QueuedLine = { seq: number; lang: string; chunks: string[] };

export type ListenQueue = {
  push(line: QueuedLine): void;
  next(): { line: QueuedLine; skipped: number } | null;
  clear(): void;
  waiting(): number;
  newest(): QueuedLine | null;
};

// With more than this many lines waiting, listening drops to the newest one (D9).
export const MAX_WAITING_LINES = 3;
export const MAX_CHUNK_CHARS = 200;

// D11: only a final line translated into the guest's language is read; a line spoken in the guest's language is not.
export function isListenable(line: ListenLine, language: string): boolean {
  return (
    line.kind === 'final' && line.translated && line.lang === language && line.from !== language
  );
}

// D11: Listen is offered when the guest has a language and some line is spoken in another one.
export function showsListen(captionsListening: string[], language: string | null): boolean {
  if (language === null) return false;
  return captionsListening.some((spoken) => spoken !== language);
}

// A sentence ends at a CJK ender anywhere, or at a Latin ender followed by space or the end. A Latin ender followed by
// text ("3.5", "example.com") is part of the sentence and does not stop the match.
const SENTENCE =
  /(?:[^.!?。！？]|[.!?]+(?=[^\s.!?]))*(?:[。！？]+|[.!?]+(?=\s|$))[)"'”’\]]*\s*|[^]+$/gu;

function sentencesOf(text: string): string[] {
  return text.match(SENTENCE) ?? [];
}

export type Segmenter = (text: string) => string[];

// Fallback for runtimes without Intl.Segmenter (Hermes may lack it): code points, with each combining mark joined to the
// character before it, so a surrogate pair or a mark is never cut.
export function segmentByCodePoints(text: string): string[] {
  const out: string[] = [];
  for (const cp of text) {
    if (out.length > 0 && /\p{M}/u.test(cp)) out[out.length - 1] += cp;
    else out.push(cp);
  }
  return out;
}

let graphemeSegmenter: Intl.Segmenter | null | undefined;

// Grapheme clusters through Intl.Segmenter when the runtime has it, else code points. Created on first use.
export function segmentGraphemes(text: string): string[] {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter =
      typeof Intl !== 'undefined' && 'Segmenter' in Intl
        ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
        : null;
  }
  if (graphemeSegmenter === null) return segmentByCodePoints(text);
  return Array.from(graphemeSegmenter.segment(text), (part) => part.segment);
}

// The longest prefix of `text` of at most MAX_CHUNK_CHARS UTF-16 units that ends between segments. A single segment
// longer than the limit is taken whole.
export function segmentPrefix(text: string, segment: Segmenter = segmentGraphemes): string {
  let end = 0;
  for (const part of segment(text)) {
    if (end + part.length > MAX_CHUNK_CHARS && end > 0) break;
    end += part.length;
  }
  return text.slice(0, end);
}

// Splits an over-long sentence: at the last space before the limit, else (Thai, no spaces) on a grapheme boundary.
function splitLong(sentence: string): string[] {
  const parts: string[] = [];
  let rest = sentence.trim();
  while (rest.length > MAX_CHUNK_CHARS) {
    const cut = rest.lastIndexOf(' ', MAX_CHUNK_CHARS);
    const head = cut > 0 ? rest.slice(0, cut) : segmentPrefix(rest);
    parts.push(head.trim());
    rest = rest.slice(head.length).trim();
  }
  if (rest.length > 0) parts.push(rest);
  return parts;
}

// Packs a line's sentences into chunks of at most MAX_CHUNK_CHARS where possible; a short line is one chunk.
export function chunkText(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_CHUNK_CHARS) return trimmed.length === 0 ? [] : [trimmed];
  const chunks: string[] = [];
  let current = '';
  for (const raw of sentencesOf(trimmed)) {
    const sentence = raw.trim();
    if (sentence.length === 0) continue;
    for (const piece of sentence.length > MAX_CHUNK_CHARS ? splitLong(sentence) : [sentence]) {
      const joined = current.length === 0 ? piece : `${current} ${piece}`;
      if (joined.length <= MAX_CHUNK_CHARS || current.length === 0) {
        current = joined;
      } else {
        chunks.push(current);
        current = piece;
      }
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

// The queued form of a listenable line: one entry per subtitle line, text split into chunks.
export function queuedLineOf(line: ListenLine): QueuedLine {
  return { seq: line.seq, lang: line.lang, chunks: chunkText(line.text) };
}

export function createListenQueue(): ListenQueue {
  let lines: QueuedLine[] = [];
  return {
    push(line) {
      const at = lines.findIndex((l) => l.seq === line.seq);
      if (at >= 0) lines[at] = line;
      else lines.push(line);
    },
    next() {
      if (lines.length === 0) return null;
      if (lines.length > MAX_WAITING_LINES) {
        const line = lines[lines.length - 1]!;
        const skipped = lines.length - 1;
        lines = [];
        return { line, skipped };
      }
      return { line: lines.shift()!, skipped: 0 };
    },
    clear() {
      lines = [];
    },
    waiting() {
      return lines.length;
    },
    newest() {
      return lines.length === 0 ? null : lines[lines.length - 1]!;
    },
  };
}
