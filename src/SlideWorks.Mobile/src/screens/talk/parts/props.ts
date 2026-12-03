import type { ReactNode } from 'react';
import type { CaptionsSnapshot } from '../../../captions/types';
import type {
  PresentationMove,
  PresenterViewSummary,
  ReadingInCount,
  SpeakerSession,
  TimerSummary,
} from '../../../speaker/types';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { MicChoice, MicInput } from '../../../speech/mics';
import type { ModelState, ModelStatus } from '../../../speech/models/types';

// Every part's props, frozen: a part task implements its part to these and never changes them. A part takes props only.
// A sheet always renders its root view (test id), open or closed.

export type SlideSummary = PresenterViewSummary['slides'][number];

export type StatusBarProps = {
  title: string;
  slide: number;
  total: number;
  // The shown slide's part name; null when the slide has no part.
  partName: string | null;
  timer: TimerSummary | null;
  talkMinutes: number | null;
  connection: SpeakerSession['status'];
  captions: CaptionsSnapshot['state'];
  reading: ReadingInCount[];
  // True while another phone holds control: the timer is read-only then.
  disabled: boolean;
  onToggleTimer(): void;
  onOpenSubtitles(): void;
};

// The Now picture: the presenter's slide and step.
export type SlideViewProps = {
  deckId: string;
  slide: number;
  step: number;
  black: boolean;
  // The slide's title, shown in the placeholder until the page reports ready; null when it has none.
  title: string | null;
  // Counts up each time the deck's view changed: both pictures reload their page.
  reloadKey: number;
};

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
  // The join bar on the big screen (the session's joinBar); the fifth button beside Subtitles (D12, D23).
  joinBar: boolean;
  captions: CaptionsSnapshot['state'];
  disabled: boolean;
  onToggleBlack(): void;
  onToggleJoinBar(): void;
  onToggleSkipDeepDives(): void;
  onOpenSlides(): void;
  onOpenSubtitles(): void;
};

export type SlidesSheetProps = {
  visible: boolean;
  slides: SlideSummary[];
  current: number;
  // True while another phone holds control: onPick does nothing then.
  disabled: boolean;
  onPick(change: PresentationMove): void;
  onClose(): void;
};

// A language the speaker can listen for (L12 "Listening for" chips, D22): one per language of each stt model in the
// manifest, with that model's state on this phone ('ready' means the chip can be on; anything else shows as not ready).
export type ListenLanguage = { lang: string; modelId: string; state: ModelState };

// The deck's corrections list as the phone shows it, read-only (GET /api/decks/{id}/corrections).
export type CorrectionsView = {
  status: 'loading' | 'ready' | 'failed';
  items: { heard: string; meant: string }[];
};

export type SubtitlesSheetProps = {
  visible: boolean;
  captions: CaptionsSnapshot;
  // Every language that can be listened for; captions.listening holds the selected ones.
  available: ListenLanguage[];
  // Who is reading (the session's reading-in counts).
  reading: ReadingInCount[];
  bigScreen: boolean;
  // The big screen's subtitles language (null: as heard) and its choices; no choices hides the picker.
  screenLanguage: string | null;
  screenLanguages: string[];
  corrections: CorrectionsView;
  // True while another phone holds control: Start, Pause, Resume and Stop do nothing then.
  disabled: boolean;
  onStart(): void;
  onPause(): void;
  onResume(): void;
  onStop(): void;
  onSetListening(langs: string[]): void;
  onSetKeepTranscript(on: boolean): void;
  onSetBigScreen(on: boolean): void;
  onSetScreenLanguage(language: string | null): void;
  // The mic to listen through (captions.microphone, from captions.microphones); null lets the phone pick.
  onSetMicrophone(choice: MicChoice | null): void;
  onOpenSetup(): void;
  onClose(): void;
};

// The Microphone chips in both sheets: Automatic (the phone picks) and each connected mic. A chosen mic that isn't
// connected stays shown, greyed, with a note that the phone picks until it is back.
export type MicPickerProps = {
  microphone: MicChoice | null;
  microphones: MicInput[];
  // Each sheet has its own ids: a chip's key is 'auto' or `${kind}-${name}`.
  chipTestId(key: string): string;
  missingTestId: string;
  onPick(choice: MicChoice | null): void;
  // Reopens the microphone tip; the line under the chips shows its Tips link only when this is given.
  onTips?(): void;
};

// Download rows (Wi-Fi only until the speaker confirms "Download {size} over mobile data?" and the part calls onDownload
// with allowMobileData true), the mic reason, and the keep-transcript switch.
export type SetupSheetProps = {
  visible: boolean;
  // The manifest's active models (ids, languages, sizes), to label each row; statuses carry each one's state.
  models: SpeechModelView[];
  statuses: ModelStatus[];
  // The languages selected to listen for: the rows to get first.
  listening: string[];
  // Every language that can be listened for (the Listening for chips).
  available: ListenLanguage[];
  mic: CaptionsSnapshot['mic'];
  microphone: CaptionsSnapshot['microphone'];
  microphones: CaptionsSnapshot['microphones'];
  keepTranscript: boolean;
  // The captions controller's error after a failed start; null otherwise.
  error: string | null;
  // True while another phone holds control: onStart does nothing then.
  disabled: boolean;
  onDownload(ids: string[], options: { allowMobileData: boolean }): void;
  onCancel(id: string): void;
  onSetListening(langs: string[]): void;
  onSetKeepTranscript(on: boolean): void;
  onSetMicrophone(choice: MicChoice | null): void;
  // Start subtitles once the models are on this phone.
  onStart(): void;
  onClose(): void;
};

// "Subtitles stopped when you left SlideWorks." with a Resume button.
// disabled: another phone holds control, so Resume does nothing.
export type ResumeBannerProps = { disabled: boolean; onResume(): void };

// "{name} took control" with a Take control button (D41).
export type ControlBannerProps = { name: string; onTakeControl(): void };
