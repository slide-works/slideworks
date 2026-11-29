import type { ReactNode } from 'react';
import type { CaptionsSnapshot } from '../../../captions/types';
import type {
  PresentationMove,
  PresenterViewSummary,
  ReadingInCount,
  SpeakerSession,
  TimerSummary,
} from '../../../speaker/types';
import type { ModelStatus } from '../../../speech/models/types';

// Every part's props, frozen: a part task implements its part to these and never changes them. A part takes props only.
// A sheet always renders its root view (test id), open or closed.

export type SlideSummary = PresenterViewSummary['slides'][number];

export type StatusBarProps = {
  title: string;
  slide: number;
  total: number;
  timer: TimerSummary | null;
  talkMinutes: number | null;
  connection: SpeakerSession['status'];
  captions: CaptionsSnapshot['state'];
  reading: ReadingInCount[];
  onToggleTimer(): void;
  onOpenSubtitles(): void;
};

// The Now picture: the presenter's slide and step.
export type SlideViewProps = { deckId: string; slide: number; step: number; black: boolean };

// The Next picture (step 0 of the next slide); exported from SlideView.tsx.
export type NextPictureProps = { deckId: string; slide: number };

export type NextRowProps = { picture: ReactNode; headline: string | null; last: boolean };

export type NotesProps = { notes: string | null };

export type TickerProps = { text: string | null; queued: number; offline: boolean };

export type NavButtonsProps = {
  canBack: boolean;
  canForward: boolean;
  disabled: boolean;
  onBack(): void;
  onForward(): void;
};

export type ActionRowProps = {
  black: boolean;
  skipDeepDives: boolean;
  captions: CaptionsSnapshot['state'];
  disabled: boolean;
  onToggleBlack(): void;
  onToggleSkipDeepDives(): void;
  onOpenSlides(): void;
  onOpenSubtitles(): void;
};

export type SlidesSheetProps = {
  visible: boolean;
  slides: SlideSummary[];
  current: number;
  onPick(change: PresentationMove): void;
  onClose(): void;
};

export type SubtitlesSheetProps = {
  visible: boolean;
  captions: CaptionsSnapshot;
  bigScreen: boolean;
  onStart(): void;
  onPause(): void;
  onResume(): void;
  onStop(): void;
  onSetListening(langs: string[]): void;
  onSetKeepTranscript(on: boolean): void;
  onSetBigScreen(on: boolean): void;
  onOpenSetup(): void;
  onClose(): void;
};

export type SetupSheetProps = {
  visible: boolean;
  statuses: ModelStatus[];
  mic: CaptionsSnapshot['mic'];
  onDownload(ids: string[], options: { allowMobileData: boolean }): void;
  onCancel(id: string): void;
  onClose(): void;
};

// "Subtitles stopped when you left SlideWorks." with a Resume button.
export type ResumeBannerProps = { onResume(): void };

// "{name} took control" with a Take control button (D41).
export type ControlBannerProps = { name: string; onTakeControl(): void };
