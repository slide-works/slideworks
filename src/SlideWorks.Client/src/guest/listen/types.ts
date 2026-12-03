import type { ZhHantVoice } from '@slideworks/core/liveSpeech/listenChoices';

// The web listening seams' types (contract C6). "Listening" is the guest hearing the voice, not CaptionsState.listening.

export type WebVoice = { id: string; name: string; lang: string; local: boolean };

export type SpeakFailure = 'notAllowed' | 'noVoice' | 'other';

export type Utterance = {
  key: number;
  text: string;
  lang: string;
  voiceId: string | null;
  rate: number;
};

export type UtteranceEvents = {
  start(): void;
  end(): void;
  fail(code: SpeakFailure): void;
};

export type HoldResult = 'held' | 'refused' | 'unsupported';

export type ListenStatus =
  'off' | 'listening' | 'paused' | 'pausedHeadphones' | 'resumable' | 'noVoice';

export type StartChoice = { voiceId: string | null; rate: number; zhHant: ZhHantVoice | null };

export type ListenControl = {
  shown: boolean;
  status: ListenStatus;
  readingSeq: number | null;
  nextSeq: number | null;
  skipped: number;
  skippedAt: number | null;
  sheetOpen: boolean;
  language: string | null;
  // The presenter's name, for the sheet's "about 2 seconds after {speaker} says it" (C12).
  speakerName: string;
  // null while the engine is still checking.
  voices: WebVoice[] | null;
  open(): void;
  closeSheet(): void;
  preview(voiceId: string): void;
  start(choice: StartChoice): void;
  stop(): void;
  resume(): void;
  setLandscapeCaptions(shown: boolean): void;
};
