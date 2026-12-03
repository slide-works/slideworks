// The one owner of the `audienceEvent` wire shape in Core (contract C13), camelCase as the server sends it
// (Realtime/AudienceEvent.cs; samples in src/contracts/screens/audience-events.json). The SPA's richer types
// (guest/audienceEvents.ts) stay assignable to these; the app's native relay reads caption, captionsState and
// audienceState and passes every other variant on unchanged. Deep payloads the app never reads are `unknown` here.

export type RelayedCaptionKind = 'partial' | 'final';
export type RelayedCaptionsRunState = 'off' | 'live' | 'paused' | 'reconnecting';
export type RelayedCaptionsPausedBy = 'speaker' | 'leftApp' | 'handedOver';

// One subtitle line. revision is absent from a server older than SW-1149 C4.
export type RelayedCaption = {
  type: 'caption';
  seq: number;
  kind: RelayedCaptionKind;
  lang: string;
  from: string;
  text: string;
  translated: boolean;
  slide: number;
  revision?: number;
};

export type RelayedCaptionsState = {
  type: 'captionsState';
  state: RelayedCaptionsRunState;
  pausedBy: RelayedCaptionsPausedBy | null;
  listening: string[];
  speakerName: string | null;
};

export type RelayedAudienceState = {
  type: 'audienceState';
  seq: number;
  phase: 'lobby' | 'live' | 'ended';
  current: {
    index: number;
    count: number;
    layout: string;
    slots: unknown;
    steps: number;
    step: number;
    black: boolean;
    surface: 'light' | 'dark';
  } | null;
  revision: number;
  activity: unknown;
  room: {
    round: string | null;
    questions: string;
    names: boolean;
    reactions: boolean;
    listRevision: number;
  } | null;
  language: { code: string; fallbackLines: number } | null;
};

export type RelayedEvent =
  | RelayedAudienceState
  | { type: 'audienceEnded'; seq?: number }
  | { type: 'joinedCount'; count: number; revision?: number }
  | {
      type: 'readingIn';
      counts: { code: string; count: number; listeners: number }[] | null;
    }
  | { type: 'pollTally'; round: string; answered: number; counts: number[] | null }
  | { type: 'pollControl'; control: unknown }
  | {
      type: 'questionTally';
      round: string;
      listRevision: number;
      votes: { number: number; votes: number }[];
    }
  | { type: 'questionControl'; control: unknown }
  | { type: 'reactions'; slide: number; counts: Record<string, number> }
  | {
      type: 'wordCloud';
      slide: number;
      phase: string;
      round: string;
      number: number;
      revision: number;
      revealed: boolean;
      guests: number;
      words: { text: string; count: number; hidden: boolean }[];
    }
  | {
      type: 'openText';
      slide: number;
      phase: string;
      round: string;
      number: number;
      revision: number;
      revealed: boolean;
      guests: number;
      answers: { number: number; text: string; hidden: boolean }[];
    }
  | RelayedCaption
  | RelayedCaptionsState;

export const RELAYED_EVENT_TYPES = [
  'audienceState',
  'audienceEnded',
  'joinedCount',
  'readingIn',
  'pollTally',
  'pollControl',
  'questionTally',
  'questionControl',
  'reactions',
  'wordCloud',
  'openText',
  'caption',
  'captionsState',
] as const satisfies readonly RelayedEvent['type'][];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isStringOrNull = (value: unknown) => value === null || typeof value === 'string';

function isCaption(e: Record<string, unknown>): boolean {
  return (
    isNumber(e.seq) &&
    (e.kind === 'partial' || e.kind === 'final') &&
    typeof e.lang === 'string' &&
    typeof e.from === 'string' &&
    typeof e.text === 'string' &&
    typeof e.translated === 'boolean' &&
    isNumber(e.slide) &&
    (e.revision === undefined || isNumber(e.revision))
  );
}

function isCaptionsState(e: Record<string, unknown>): boolean {
  return (
    ['off', 'live', 'paused', 'reconnecting'].includes(e.state as string) &&
    (e.pausedBy === null || ['speaker', 'leftApp', 'handedOver'].includes(e.pausedBy as string)) &&
    Array.isArray(e.listening) &&
    e.listening.every((code) => typeof code === 'string') &&
    isStringOrNull(e.speakerName)
  );
}

function isAudienceState(e: Record<string, unknown>): boolean {
  return (
    isNumber(e.seq) &&
    ['lobby', 'live', 'ended'].includes(e.phase as string) &&
    (e.current === null || isRecord(e.current)) &&
    isNumber(e.revision) &&
    (e.room === null || isRecord(e.room)) &&
    (e.language === null || (isRecord(e.language) && typeof e.language.code === 'string'))
  );
}

function isReadingIn(e: Record<string, unknown>): boolean {
  return (
    e.counts === null ||
    (Array.isArray(e.counts) &&
      e.counts.every(
        (c) =>
          isRecord(c) && typeof c.code === 'string' && isNumber(c.count) && isNumber(c.listeners),
      ))
  );
}

// Reads one audienceEvent argument. Null for anything that is not a known variant or whose typed fields are wrong; the
// other variants are passed through as the server sent them (the same object, not a copy).
export function parseRelayedEvent(value: unknown): RelayedEvent | null {
  if (!isRecord(value)) return null;
  switch (value.type) {
    case 'caption':
      return isCaption(value) ? (value as unknown as RelayedEvent) : null;
    case 'captionsState':
      return isCaptionsState(value) ? (value as unknown as RelayedEvent) : null;
    case 'audienceState':
      return isAudienceState(value) ? (value as unknown as RelayedEvent) : null;
    case 'readingIn':
      return isReadingIn(value) ? (value as unknown as RelayedEvent) : null;
    default:
      return (RELAYED_EVENT_TYPES as readonly unknown[]).includes(value.type)
        ? (value as unknown as RelayedEvent)
        : null;
  }
}
