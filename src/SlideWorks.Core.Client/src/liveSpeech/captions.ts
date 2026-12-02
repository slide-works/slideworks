// TS mirrors of the captions wire (L1 and L2; samples caption-segment.json, captions-update.json, screens/captions.json).

export type CaptionKind = 'partial' | 'final';
export type CaptionsRunState = 'live' | 'paused' | 'reconnecting' | 'off';
// 'handedOver' is set only by the server, when another phone takes control (a client sending it gets bad_caption).
export type CaptionsPausedBy = 'speaker' | 'leftApp' | 'handedOver';

// SendCaption's argument. seq counts up from 1 per run; slide is 1-based; confidence is 0-1.
export type CaptionSegment = {
  seq: number;
  kind: CaptionKind;
  lang: string;
  slide: number;
  heardAtMs: number;
  sttMs: number;
  text: string;
  sttModel: string;
  confidence: number;
};

// SetCaptions' argument. pausedBy is required with 'paused' and null otherwise. 'reconnecting' is server-set only.
export type CaptionsUpdate = {
  state: CaptionsRunState;
  listening: string[];
  keepTranscript: boolean;
  pausedBy: CaptionsPausedBy | null;
};

// The `captionsState` event, and SetCaptions' and TakeControl's answer.
export type CaptionsStateSummary = {
  type: 'captionsState';
  state: CaptionsRunState;
  pausedBy: CaptionsPausedBy | null;
  listening: string[];
  speakerName: string | null;
};

// The `caption` event a watch group or guest language group receives.
export type CaptionLineSummary = {
  type: 'caption';
  seq: number;
  kind: CaptionKind;
  lang: string;
  from: string;
  text: string;
  translated: boolean;
  slide: number;
  // 0 for a first send; a final sent again with a higher revision replaces the one with the same seq.
  revision: number;
};
