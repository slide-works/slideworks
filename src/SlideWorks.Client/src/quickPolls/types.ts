// SW-619's quick poll shapes (C2, C3, C4, C9, C10), mirroring src/contracts/screens/quick-polls.json and the C# records in
// Features/QuickPolls/Contracts. A quick poll's view and activity are a poll's (polls/types.ts) with `quick` set.

import type { OpenResponseControlView } from '../openResponses/types';
import type { PollControlView, PollResultsRound } from '../polls/types';

// The presets that run a poll's rounds, and the two that ask for words or a short text (C11).
export type QuickPollPreset = 'yesNo' | 'yesNoNotSure' | 'agree' | 'rating' | 'abcd' | 'number';
export type QuickOpenPreset = 'cloud' | 'text';
export type QuickPreset = QuickPollPreset | QuickOpenPreset;

// Where "Save as slide" stands: not saved, waiting for the talk to end, or a slide of the deck.
export type QuickSaved = 'none' | 'waiting' | 'slide';

// PollControlView.quick. `dismissed` is for good: drop any view that carries a dismissed id, however late it lands.
export type QuickControl = {
  id: string;
  preset: QuickPreset;
  // A to D only: true when any answer's text was typed.
  typed: boolean;
  small: boolean;
  dismissed: boolean;
  saved: QuickSaved;
};

// PollActivity.quick. With `typed` false, a phone shows its own language's words for the preset's texts, by position.
export type QuickActivity = { preset: QuickPreset; typed: boolean };

// The body of POST /api/decks/{id}/quick-polls. `slide` is 1-based. `options` is for A to D, `lowest` and `highest` for
// Number.
export type StartQuickPoll = {
  slide: number;
  preset: QuickPreset;
  question?: string;
  options?: string[];
  lowest?: number;
  highest?: number;
  hideResults?: boolean;
};

export type QuickPollSize = { small: boolean };

export type SaveQuickPoll = { question?: string };

// What a quick poll action answers. `open` is a word cloud's or short text's, `poll` every other preset's.
export type QuickPollView =
  { poll: PollControlView; open?: never } | { poll?: never; open: OpenResponseControlView };

// One quick poll of the last talk, and the answer to Save. `askedOn` and `savedSlide` are slide numbers; `summary` is
// worded by the server.
export type QuickPollItem = {
  id: string;
  preset: QuickPreset;
  question: string;
  askedOn: number;
  answered: number;
  summary: string;
  saved: QuickSaved;
  savedSlide: number | null;
};

// GET /api/decks/{id}/quick-polls. With no polls, `playedOn` is null and the card isn't drawn.
export type QuickPollList = { playedOn: string | null; joined: number; polls: QuickPollItem[] };

// get_poll_results over MCP (C10): a quick poll, totals only.
export type QuickPollResult = {
  id: string;
  preset: QuickPreset;
  question: string;
  options: string[];
  askedOn: number;
  startedAt: string;
  // A word cloud's rounds give its words, a short text's its answers, and every other preset's are a poll's.
  rounds: (PollResultsRound | QuickCloudResultsRound | QuickTextResultsRound)[];
};

type QuickOpenRound = { number: number; open: boolean; answered: number; joined: number };

// Hidden words are left out; most first.
export type QuickCloudResultsRound = QuickOpenRound & {
  words: { text: string; count: number }[];
};

// The first 200 answers in arrival order, and how many there are. Hidden ones are left out.
export type QuickTextResultsRound = QuickOpenRound & { answers: string[]; total: number };

export type DeckQuickPolls = { quickPolls: QuickPollResult[] };

// Why a quick poll route refused (409 { error }).
export const QUICK_POLL_REFUSALS = [
  'not_live',
  'slide_moved',
  'slide_has_question',
  'quick_poll_open',
  'wrong_phase',
  'already_visible',
  'no_answers',
  'already_saved',
] as const;

export type QuickPollRefusalCode = (typeof QUICK_POLL_REFUSALS)[number];

export type QuickPollRefusal = { error: QuickPollRefusalCode };
