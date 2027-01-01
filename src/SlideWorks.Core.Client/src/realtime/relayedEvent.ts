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

// The clock of an open round with a time limit, as sent. Left off without a limit, and no check looks at it.
export type RelayedRoundClock = { closesAt: number; limitMs: number; now: number };

export type RelayedPollActivity = {
  type: 'poll';
  round: string | null;
  number: number;
  phase: 'draft' | 'open' | 'closed';
  question: string;
  options: string[];
  pick: 'one' | 'upTo';
  max: number | null;
  results: 'live' | 'afterAnswer' | 'afterClose';
  roomSeesCounts: boolean;
  correct: number | null;
  answers?: 'choice' | 'text' | 'cloud';
  // There on a question only.
  ask?: unknown;
  // A guess's real number, once shown.
  answer?: number;
  clock?: RelayedRoundClock;
};

// A guest's countdown (SW-614 C3): a clock while running, else leftMs.
export type RelayedCountdown = {
  here: boolean;
  state: 'ready' | 'running' | 'paused';
  limitMs: number;
  warnMs: number;
  label?: string;
  clock?: RelayedRoundClock;
  leftMs?: number;
};

// A guest's wheel (SW-623 C5). The app passes it on as it is; last must not be shown while spin has time to run.
export type RelayedWheel = {
  total: number;
  on: number;
  off: number[];
  last?: { index: number; name: string };
  before: string[];
  spin?: { id: number; clock: RelayedRoundClock; land: number };
};

export type RelayedAudienceState = {
  type: 'audienceState';
  seq: number;
  phase: 'lobby' | 'live' | 'ended';
  // Null unless phase is "live"; slots is the layout's slot record, not checked deeper here.
  current: {
    index: number;
    count: number;
    layout: string;
    slots: Record<string, unknown>;
    steps: number;
    step: number;
    black: boolean;
    surface: 'light' | 'dark';
    // The slide's timer; left off without one.
    timer?: { limitMs: number; warnMs: number; label?: string };
  } | null;
  revision: number;
  // Null on a slide with no poll and in every phase but "live".
  activity: RelayedPollActivity | null;
  // Null in every phase but "live".
  room: {
    round: string | null;
    questions: 'open' | 'closed' | 'offHere' | 'off';
    names: boolean;
    reactions: boolean;
    listRevision: number;
  } | null;
  language: { code: string; fallbackLines: number } | null;
  // Left off when there is nothing to show.
  countdown?: RelayedCountdown;
  // There only while the slide on screen is a wheel.
  wheel?: RelayedWheel;
};

export type RelayedPollControl = {
  seq: number;
  slide: number;
  round: string | null;
  number: number;
  phase: 'draft' | 'open' | 'closed';
  settings: {
    pick: 'one' | 'upTo';
    max: number | null;
    results: 'live' | 'afterAnswer' | 'afterClose';
    correct: number | null;
    opens: 'onArrival' | 'manual';
    privacy: 'private';
    answers?: 'choice' | 'text' | 'cloud';
    // A guess's real number.
    answer?: number;
    // The time limit of a round in seconds.
    limit?: number;
  };
  question: string;
  options: string[];
  answered: number;
  joined: number;
  counts: number[];
  roomSeesCounts: boolean;
  revealed: boolean;
  answerShown: boolean;
  rounds: { number: number; answered: number; joined: number }[];
  replies?: string[] | null;
  words?: { text: string; count: number }[] | null;
  // There on a question only.
  ask?: unknown;
  results?: unknown;
  clock?: RelayedRoundClock;
};

export type RelayedReactionEmoji = 'thumbsUp' | 'heart' | 'laugh' | 'wow' | 'clap';

export type RelayedQuestionControl = {
  seq: number;
  live: boolean;
  round: string | null;
  settings: {
    questions: 'open' | 'closed' | 'off';
    review: boolean;
    names: boolean;
    reactions: boolean;
    showOn: 'anySlide' | 'qaSlide';
  };
  here: { slide: number; questions: boolean; reactions: boolean } | null;
  slides: { slide: number; questions: boolean; reactions: boolean }[];
  counts: { open: number; waiting: number; answered: number; hidden: number };
  onScreen: number | null;
  questions: {
    number: number;
    text: string;
    name: string | null;
    age: string;
    state: 'waiting' | 'open' | 'answered';
    hidden: boolean;
    onScreen: boolean;
    votes: number;
  }[];
  reactions: Record<RelayedReactionEmoji, number>;
};

// An open-response round: a draft has no round id, an open or closed one has.
type RelayedOpenResponseFields = {
  slide: number;
  number: number;
  revision: number;
  revealed: boolean;
  guests: number;
  clock?: RelayedRoundClock;
} & ({ phase: 'draft'; round?: undefined } | { phase: 'open' | 'closed'; round: string });

export type RelayedEvent =
  | RelayedAudienceState
  | { type: 'audienceEnded'; seq?: number }
  | { type: 'joinedCount'; count: number; revision?: number }
  | {
      type: 'readingIn';
      counts: { code: string; count: number; listeners: number }[] | null;
    }
  | {
      type: 'pollTally';
      round: string;
      answered: number;
      counts: number[] | null;
      // A question's numbers, one per text.
      room?: (number | null)[] | null;
    }
  | { type: 'pollControl'; control: RelayedPollControl }
  | {
      type: 'questionTally';
      round: string;
      listRevision: number;
      votes: { number: number; votes: number }[];
    }
  | { type: 'questionControl'; control: RelayedQuestionControl }
  | { type: 'reactions'; slide: number; counts: Record<RelayedReactionEmoji, number> }
  | (RelayedOpenResponseFields & {
      type: 'wordCloud';
      words: { text: string; count: number; hidden: boolean }[];
    })
  | (RelayedOpenResponseFields & {
      type: 'openText';
      answers: { number: number; text: string; hidden: boolean }[];
    })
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

type Rec = Record<string, unknown>;

const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isCount = (value: unknown): value is number => isNumber(value) && value >= 0;
const isString = (value: unknown): value is string => typeof value === 'string';
const isBool = (value: unknown): value is boolean => typeof value === 'boolean';
const isStringOrNull = (value: unknown) => value === null || isString(value);
const isNumberOrNull = (value: unknown) => value === null || isNumber(value);
const oneOf = (value: unknown, allowed: readonly string[]) =>
  isString(value) && allowed.includes(value);
const isArrayOf = (value: unknown, check: (item: unknown) => boolean) =>
  Array.isArray(value) && value.every(check);
const isOptional = (value: unknown, check: (v: unknown) => boolean) =>
  value === undefined || check(value);

const PHASES = ['draft', 'open', 'closed'] as const;
const PICKS = ['one', 'upTo'] as const;
const RESULTS = ['live', 'afterAnswer', 'afterClose'] as const;
const ANSWERS = ['choice', 'text', 'cloud'] as const;
const EMOJI = ['thumbsUp', 'heart', 'laugh', 'wow', 'clap'] as const;

const isCaption = (e: Rec) =>
  isNumber(e.seq) &&
  oneOf(e.kind, ['partial', 'final']) &&
  isString(e.lang) &&
  isString(e.from) &&
  isString(e.text) &&
  isBool(e.translated) &&
  isNumber(e.slide) &&
  isOptional(e.revision, isNumber);

const isCaptionsState = (e: Rec) =>
  oneOf(e.state, ['off', 'live', 'paused', 'reconnecting']) &&
  (e.pausedBy === null || oneOf(e.pausedBy, ['speaker', 'leftApp', 'handedOver'])) &&
  isArrayOf(e.listening, isString) &&
  isStringOrNull(e.speakerName);

const isCurrent = (v: unknown) =>
  isRecord(v) &&
  isCount(v.index) &&
  isCount(v.count) &&
  v.count > 0 &&
  v.index < v.count + 1 &&
  isString(v.layout) &&
  v.layout !== '' &&
  isRecord(v.slots) &&
  isCount(v.steps) &&
  isCount(v.step) &&
  v.step <= v.steps &&
  isBool(v.black) &&
  oneOf(v.surface, ['light', 'dark']);

const isPollActivity = (v: unknown) =>
  isRecord(v) &&
  v.type === 'poll' &&
  isStringOrNull(v.round) &&
  (v.phase === 'draft' ? v.round === null : v.round !== null) &&
  isCount(v.number) &&
  oneOf(v.phase, PHASES) &&
  isString(v.question) &&
  isArrayOf(v.options, isString) &&
  oneOf(v.pick, PICKS) &&
  isNumberOrNull(v.max) &&
  oneOf(v.results, RESULTS) &&
  isBool(v.roomSeesCounts) &&
  isNumberOrNull(v.correct) &&
  isOptional(v.answers, (a) => oneOf(a, ANSWERS));

const isRoom = (v: unknown) =>
  isRecord(v) &&
  isStringOrNull(v.round) &&
  oneOf(v.questions, ['open', 'closed', 'offHere', 'off']) &&
  isBool(v.names) &&
  isBool(v.reactions) &&
  isCount(v.listRevision);

const isLanguage = (v: unknown) =>
  isRecord(v) && isString(v.code) && v.code !== '' && isCount(v.fallbackLines);

const isAudienceState = (e: Rec) =>
  isNumber(e.seq) &&
  oneOf(e.phase, ['lobby', 'live', 'ended']) &&
  (e.current === null ? true : e.phase === 'live' && isCurrent(e.current)) &&
  isNumber(e.revision) &&
  (e.activity === null ? true : e.phase === 'live' && isPollActivity(e.activity)) &&
  (e.room === null ? true : e.phase === 'live' && isRoom(e.room)) &&
  (e.language === null || isLanguage(e.language));

const isReadingIn = (e: Rec) =>
  e.counts === null ||
  isArrayOf(
    e.counts,
    (c) => isRecord(c) && isString(c.code) && isCount(c.count) && isCount(c.listeners),
  );

const isPollTally = (e: Rec) =>
  isString(e.round) && isCount(e.answered) && (e.counts === null || isArrayOf(e.counts, isCount));

const isPollControl = (v: unknown) => {
  if (!isRecord(v)) return false;
  const s = v.settings;
  return (
    isNumber(v.seq) &&
    isNumber(v.slide) &&
    isStringOrNull(v.round) &&
    (v.phase === 'draft' ? v.round === null : v.round !== null) &&
    isCount(v.number) &&
    oneOf(v.phase, PHASES) &&
    isRecord(s) &&
    oneOf(s.pick, PICKS) &&
    isNumberOrNull(s.max) &&
    oneOf(s.results, RESULTS) &&
    isNumberOrNull(s.correct) &&
    oneOf(s.opens, ['onArrival', 'manual']) &&
    s.privacy === 'private' &&
    isOptional(s.answers, (a) => oneOf(a, ANSWERS)) &&
    isString(v.question) &&
    isArrayOf(v.options, isString) &&
    isCount(v.answered) &&
    isCount(v.joined) &&
    isArrayOf(v.counts, isCount) &&
    isBool(v.roomSeesCounts) &&
    isBool(v.revealed) &&
    isBool(v.answerShown) &&
    isArrayOf(
      v.rounds,
      (r) => isRecord(r) && isCount(r.number) && isCount(r.answered) && isCount(r.joined),
    ) &&
    isOptional(v.replies, (r) => r === null || isArrayOf(r, isString)) &&
    isOptional(
      v.words,
      (w) => w === null || isArrayOf(w, (x) => isRecord(x) && isString(x.text) && isCount(x.count)),
    )
  );
};

const isQuestionTally = (e: Rec) =>
  isString(e.round) &&
  isCount(e.listRevision) &&
  isArrayOf(e.votes, (v) => isRecord(v) && isCount(v.number) && isCount(v.votes));

const isSlideView = (v: unknown) =>
  isRecord(v) && isNumber(v.slide) && isBool(v.questions) && isBool(v.reactions);

const isReactionCounts = (v: unknown) => isRecord(v) && EMOJI.every((emoji) => isCount(v[emoji]));

const isQuestionControl = (v: unknown) => {
  if (!isRecord(v)) return false;
  const s = v.settings;
  const c = v.counts;
  return (
    isNumber(v.seq) &&
    isBool(v.live) &&
    isStringOrNull(v.round) &&
    isRecord(s) &&
    oneOf(s.questions, ['open', 'closed', 'off']) &&
    isBool(s.review) &&
    isBool(s.names) &&
    isBool(s.reactions) &&
    oneOf(s.showOn, ['anySlide', 'qaSlide']) &&
    (v.here === null || isSlideView(v.here)) &&
    isArrayOf(v.slides, isSlideView) &&
    isRecord(c) &&
    isCount(c.open) &&
    isCount(c.waiting) &&
    isCount(c.answered) &&
    isCount(c.hidden) &&
    isNumberOrNull(v.onScreen) &&
    isArrayOf(
      v.questions,
      (q) =>
        isRecord(q) &&
        isCount(q.number) &&
        isString(q.text) &&
        isStringOrNull(q.name) &&
        isString(q.age) &&
        oneOf(q.state, ['waiting', 'open', 'answered']) &&
        isBool(q.hidden) &&
        isBool(q.onScreen) &&
        isCount(q.votes),
    ) &&
    isReactionCounts(v.reactions)
  );
};

// A draft round has no id; an open or closed one has.
const isOpenResponse = (e: Rec) =>
  isNumber(e.slide) &&
  isCount(e.number) &&
  isNumber(e.revision) &&
  isBool(e.revealed) &&
  isCount(e.guests) &&
  oneOf(e.phase, PHASES) &&
  (e.phase === 'draft' ? e.round === undefined : isString(e.round));

const isWordCloud = (e: Rec) =>
  isOpenResponse(e) &&
  isArrayOf(
    e.words,
    (w) => isRecord(w) && isString(w.text) && isCount(w.count) && isBool(w.hidden),
  );

const isOpenText = (e: Rec) =>
  isOpenResponse(e) &&
  isArrayOf(
    e.answers,
    (a) => isRecord(a) && isCount(a.number) && isString(a.text) && isBool(a.hidden),
  );

const CHECKS: Record<RelayedEvent['type'], (e: Rec) => boolean> = {
  audienceState: isAudienceState,
  audienceEnded: (e) => isOptional(e.seq, isNumber),
  joinedCount: (e) => isCount(e.count) && isOptional(e.revision, isNumber),
  readingIn: isReadingIn,
  pollTally: isPollTally,
  pollControl: (e) => isPollControl(e.control),
  questionTally: isQuestionTally,
  questionControl: (e) => isQuestionControl(e.control),
  reactions: (e) => isNumber(e.slide) && isReactionCounts(e.counts),
  wordCloud: isWordCloud,
  openText: isOpenText,
  caption: isCaption,
  captionsState: isCaptionsState,
};

// Reads one audienceEvent argument. Null for anything that is not a known variant or that lacks a required field or
// breaks an invariant of its variant; a valid event is returned as the server sent it (the same object, not a copy).
export function parseRelayedEvent(value: unknown): RelayedEvent | null {
  if (!isRecord(value) || !isString(value.type)) return null;
  if (!Object.hasOwn(CHECKS, value.type)) return null;
  return CHECKS[value.type as RelayedEvent['type']](value) ? (value as RelayedEvent) : null;
}
