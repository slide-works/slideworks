import type { CaptionLine, CaptionsState } from '../captions/types';
import type { Countdown, SlideTimer } from '../countdown/types';
import type { OpenTextEvent, WordCloudEvent } from '../openResponses/types';
import type { PollActivity, PollControl, PollTally } from '../polls/types';
import type { QaRoom, QuestionControl, QuestionTally, ReactionsBurst } from '../qa/types';
import type { LayoutName, Slots } from '../slides/slots';
import type { Wheel } from '../wheel/types';

// Mirrors src/contracts/screens/audience-events.json and AudienceEvent.cs (SW-5 J4). Every event goes on the hub method
// "audienceEvent" and has a "type" discriminator.
export const AUDIENCE_EVENT_METHOD = 'audienceEvent';

export type AudiencePhase = 'lobby' | 'live' | 'ended';

// The one slide on screen, projected with no notes and no deep-dive mark (D15). One variant per layout, so narrowing on
// `layout` narrows `slots`.
export type AudienceCurrent = {
  [L in LayoutName]: {
    index: number;
    count: number;
    layout: L;
    slots: Slots[L];
    steps: number;
    step: number;
    black: boolean;
    surface: 'light' | 'dark';
    // Left off when the slide has no timer; no key, chime or start setting (C2).
    timer?: SlideTimer;
  };
}[LayoutName];

// The language a guest's state is composed in (SW-883 K5). fallbackLines is the slide on screen's missing plus stale
// lines, which the phone shows in the primary language; untranslated emphasis entries are not counted (D24).
export type AudienceLanguage = { code: string; fallbackLines: number };

// A file the room may download (SW-569 C10). here means it goes with the slide on screen.
export type AudienceFile = { id: string; name: string; kind: string; size: string; here: boolean };

// The guest's view of the talk: a position, not content. seq only increases; current is null unless phase is "live";
// activity is the poll on screen (SW-6 V5), and null on a slide with no poll and in every phase but "live". room is
// what the room may do with questions and reactions on the slide on screen (SW-9 Q1), null in every phase but "live".
// language is the language the state is composed in (SW-883 K5), null while the deck's translations are off.
export type AudienceState = {
  type: 'audienceState';
  seq: number;
  phase: AudiencePhase;
  current: AudienceCurrent | null;
  revision: number;
  activity: PollActivity | null;
  room: QaRoom | null;
  language: AudienceLanguage | null;
  // The files the room has (SW-569 C10), left off when it has none and in every phase but "live".
  files?: AudienceFile[];
  // Left off when there is nothing to show (C3).
  countdown?: Countdown & { here: boolean };
  // There only when the slide on screen is a wheel, without key, picked, stays or canSpin (C5).
  wheel?: Wheel;
};

// The session ended: the page shows the thank-you state. seq is from the states' own source: a state with a seq at or below it
// is older than the end and is ignored. Absent from an older server.
export type AudienceEnded = { type: 'audienceEnded'; seq?: number };

// Owner only (audience-watch group): how many guests are joined.
// revision grows with every count the server reads; a count with a lower revision than one shown is stale. Absent from an older server.
export type JoinedCount = { type: 'joinedCount'; count: number; revision?: number };

// SW-886 K11: guests connected now who read the deck in one language; listeners is how many of them have the voice on
// (0 to count, counts only, never who).
export type ReadingInCount = { code: string; count: number; listeners: number };

// Owner only (audience-watch group): guests connected now, by language. counts is null when translations were turned off.
export type ReadingIn = { type: 'readingIn'; counts: ReadingInCount[] | null };

// SW-6 (V5): a round's tally, to guests and the big screen (counts null while hidden from the receiver), and the
// presenter's poll view, to the presenter's screens only. Their shapes are in polls/types.ts.
// SW-9 (Q5): the questions' votes, to guests and the big screen; the presenter's Q&A view and the reaction taps, to the
// presenter's screens only. Their shapes are in qa/types.ts.
// SW-8: a word-cloud or open-text slide's round, to guests and the big screen and to the presenter's screens. Their
// shapes are in openResponses/types.ts.
// SW-884 (L2): a caption line and the captions room's state, to guests and the owner's screens. Their shapes are in
// captions/types.ts.
export type AudienceEvent =
  | AudienceState
  | AudienceEnded
  | JoinedCount
  | ReadingIn
  | PollTally
  | PollControl
  | QuestionTally
  | QuestionControl
  | ReactionsBurst
  | WordCloudEvent
  | OpenTextEvent
  | CaptionLine
  | CaptionsState;

export function isAudienceEvent(value: unknown): value is AudienceEvent {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return (
    type === 'audienceState' ||
    type === 'audienceEnded' ||
    type === 'joinedCount' ||
    type === 'readingIn' ||
    type === 'pollTally' ||
    type === 'pollControl' ||
    type === 'questionTally' ||
    type === 'questionControl' ||
    type === 'reactions' ||
    type === 'wordCloud' ||
    type === 'openText' ||
    type === 'caption' ||
    type === 'captionsState'
  );
}
