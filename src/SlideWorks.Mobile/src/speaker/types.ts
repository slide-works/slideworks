import type { PresentationStateSummary } from '@slideworks/core/realtime/shapes';

// Structural subsets of presenter.json, presentation-state.json and SW-886's readingIn: only the fields the parts read.
export type PresenterViewSummary = {
  id: string;
  title: string;
  talkMinutes: number | null;
  parts: { name: string; short: string }[];
  slides: {
    number: number;
    part: number;
    deepDive: boolean;
    steps: number;
    headline: string;
    notes: string;
  }[];
};

export type TimerSummary = { state: 'notStarted' | 'running' | 'paused'; elapsedMs: number };

export type ReadingInCount = { code: string; count: number; listeners: number };

export type SpeakerState = PresentationStateSummary & {
  black: boolean;
  skipDeepDives: boolean;
  timer: TimerSummary;
  talkMinutes: number | null;
};

export type PresentationMove = Partial<{
  slide: number;
  step: number;
  black: boolean;
  skipDeepDives: boolean;
}>;

// The one bearer connection that joined the presentation: SendCaption, SetCaptions and TakeControl go over it.
export type SpeakerHubLease = {
  invoke<T>(method: string, ...args: unknown[]): Promise<T>;
  // Fires after each successful re-JoinPresentation.
  onRejoined(listener: () => void): () => void;
  rejoin(): Promise<void>;
  // The 1-based slide the server last sent.
  slide(): number;
};

// D40/D41: one phone is in control. mine is false while another phone holds it; name is the holder's display name
// (null when no phone holds it); handedCaptions is true when the take returned captions other than off.
export type SpeakerControl = { mine: boolean; name: string | null; handedCaptions: boolean };

export type SpeakerSession = {
  status: 'connecting' | 'live' | 'reconnecting' | 'notFound';
  view: PresenterViewSummary | null;
  state: SpeakerState | null;
  joinBar: boolean;
  bigScreen: boolean;
  // The language the big screen shows the subtitles in (null: as heard) and the ones it can be set to: the deck's primary
  // and translation languages, none while translations are off.
  screenLanguage: string | null;
  screenLanguages: string[];
  move(change: PresentationMove): void;
  timer(command: 'pause' | 'resume'): void;
  setJoinBar(on: boolean): Promise<void>;
  setBigScreen(on: boolean): Promise<void>;
  setScreenLanguage(language: string | null): Promise<void>;
  reading: ReadingInCount[];
  hub: SpeakerHubLease;
  control: SpeakerControl;
  takeControl(): Promise<void>;
};
