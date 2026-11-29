// Builders for the live-speech DTOs, made from the JSON samples the server's contract tests pin, so the app and the
// server can't drift. Each sample `satisfies Widen<CoreType>`; builders.test.ts checks the literals tsc can't.
import type {
  CaptionLineSummary,
  CaptionSegment,
  CaptionsStateSummary,
} from '@slideworks/core/liveSpeech/captions';
import type { ControlTaken, PresentationControl } from '@slideworks/core/liveSpeech/control';
import type { PairingView } from '@slideworks/core/liveSpeech/pairing';
import type {
  LivePresentation,
  LivePresentationsView,
} from '@slideworks/core/liveSpeech/presentations';
import type { SpeakerViewToken } from '@slideworks/core/liveSpeech/speakerView';
import type { SpeechModelsView } from '@slideworks/core/liveSpeech/speechModels';
import captionSegmentJson from '../../../../contracts/caption-segment.json';
import presentationControlJson from '../../../../contracts/presentation-control.json';
import captionsJson from '../../../../contracts/screens/captions.json';
import pairingJson from '../../../../contracts/screens/pairing.json';
import presentationsJson from '../../../../contracts/screens/presentations.json';
import presenterJson from '../../../../contracts/screens/presenter.json';
import presentationStateJson from '../../../../contracts/presentation-state.json';
import speakerViewTokenJson from '../../../../contracts/screens/speaker-view-token.json';
import speechModelsJson from '../../../../contracts/screens/speech-models.json';
import type { PresenterViewSummary, SpeakerState, TimerSummary } from '../../speaker/types';
import type { Widen } from '../widen';

export const liveSamples = {
  segment: captionSegmentJson.final satisfies Widen<CaptionSegment> as CaptionSegment,
  caption: captionsJson.finalTranslated satisfies Widen<CaptionLineSummary> as CaptionLineSummary,
  captionsPausedLeftApp:
    captionsJson.pausedLeftApp satisfies Widen<CaptionsStateSummary> as CaptionsStateSummary,
  captionsPausedHandedOver:
    captionsJson.pausedHandedOver satisfies Widen<CaptionsStateSummary> as CaptionsStateSummary,
  control:
    presentationControlJson.presentationControl satisfies Widen<PresentationControl> as PresentationControl,
  controlTaken: presentationControlJson.controlTaken satisfies Widen<ControlTaken> as ControlTaken,
  presentations: presentationsJson satisfies Widen<LivePresentationsView> as LivePresentationsView,
  speechModels: speechModelsJson satisfies Widen<SpeechModelsView> as SpeechModelsView,
  pairing: pairingJson satisfies Widen<PairingView> as PairingView,
  speakerViewToken: speakerViewTokenJson satisfies Widen<SpeakerViewToken> as SpeakerViewToken,
  presenter: presenterJson,
  presentationState: presentationStateJson,
};

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const aCaptionSegment = (overrides: Partial<CaptionSegment> = {}): CaptionSegment => ({
  ...copy(liveSamples.segment),
  ...overrides,
});

export const aCaptionLine = (overrides: Partial<CaptionLineSummary> = {}): CaptionLineSummary => ({
  ...copy(liveSamples.caption),
  ...overrides,
});

export const aCaptionsState = (
  overrides: Partial<CaptionsStateSummary> = {},
): CaptionsStateSummary => ({ ...copy(liveSamples.captionsPausedLeftApp), ...overrides });

export const aPresentationControl = (
  overrides: Partial<PresentationControl> = {},
): PresentationControl => ({ ...copy(liveSamples.control), ...overrides });

export const aControlTaken = (overrides: Partial<ControlTaken> = {}): ControlTaken => ({
  ...copy(liveSamples.controlTaken),
  ...overrides,
});

export const aLivePresentation = (overrides: Partial<LivePresentation> = {}): LivePresentation => ({
  ...copy(liveSamples.presentations.presentations[0]),
  ...overrides,
});

export const aSpeechModels = (overrides: Partial<SpeechModelsView> = {}): SpeechModelsView => ({
  ...copy(liveSamples.speechModels),
  ...overrides,
});

// The speaker session's view of presenter.json: only the fields the parts read.
export function aPresenterView(
  overrides: Partial<PresenterViewSummary> = {},
): PresenterViewSummary {
  const p = copy(liveSamples.presenter);
  return {
    id: p.id,
    title: p.title,
    talkMinutes: p.talkMinutes,
    parts: p.parts.map(({ name, short }) => ({ name, short })),
    slides: p.slides.map(({ number, part, deepDive, steps, headline, notes }) => ({
      number,
      part,
      deepDive,
      steps,
      headline,
      notes,
    })),
    ...overrides,
  };
}

// presentation-state.json (the sample's own fields, which is a superset of the session's state).
export function aSpeakerState(overrides: Partial<SpeakerState> = {}): SpeakerState {
  const s = copy(liveSamples.presentationState);
  return {
    deckId: s.deckId,
    epoch: s.epoch,
    seq: s.seq,
    slide: s.slide,
    step: s.step,
    black: s.black,
    skipDeepDives: s.skipDeepDives,
    timer: { ...s.timer, state: s.timer.state as TimerSummary['state'] },
    talkMinutes: s.talkMinutes,
    ...overrides,
  };
}
