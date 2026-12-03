import type { RelayedEvent } from './relayedEvent';

// The app's narrow views of the deck hub's wire (contract K3), camelCase as the server sends them. They are structural
// subsets: the SPA's full types (guest/audienceEvents.ts, presentation/) stay in the SPA and are assignable to them.

// The slide on screen: index is 1-based (Realtime/AudienceSlide.cs).
export type AudienceSlideSummary = { index: number; count: number };

// JoinAudience's answer and the audienceEvent that replaces it. There is no deckId on the wire.
export type AudienceStateSummary = {
  type: 'audienceState';
  seq: number;
  phase: 'lobby' | 'live' | 'ended';
  current: AudienceSlideSummary | null;
};

export type AudienceEndedSummary = { type: 'audienceEnded' };

// A view over RelayedEvent (relayedEvent.ts owns the full shape): the two the app reads, and the discriminator of every
// other variant (polls, Q&A, reactions, captions, …), which the guest lobby ignores.
export type AudienceEventSummary =
  | AudienceStateSummary
  | AudienceEndedSummary
  | { type: Exclude<RelayedEvent['type'], 'audienceState' | 'audienceEnded'> };

// slide is 1-based, step 0-based (Realtime/Presenting/PresentationState.cs). epoch and seq order the states: apply one
// when its epoch differs from the last applied, or the epoch is the same and its seq is higher (P1).
export type PresentationStateSummary = {
  deckId: string;
  epoch: string;
  seq: number;
  slide: number;
  step: number;
};

// JoinPresentation's answer.
export type PresentationJoinedSummary = { state: PresentationStateSummary };
