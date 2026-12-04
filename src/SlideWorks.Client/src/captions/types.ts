// Live subtitles' wire shapes (SW-884 L2, D41), mirrored by hand from Realtime/AudienceEvent.cs and the hub's records.
// They are audience events (hub method "audienceEvent", discriminated by "type"), except PresentationControl, which has
// its own hub event. Enums are camelCase strings. Samples: src/contracts/screens/captions.json and presentation-control.json.

export type CaptionKind = 'partial' | 'final';

export type CaptionsRunState = 'off' | 'live' | 'paused' | 'reconnecting';

// Only the server sets handedOver (control moved to another phone, D40); a client sending it gets bad_caption.
export type CaptionsPausedBy = 'speaker' | 'leftApp' | 'handedOver';

// One line of subtitles. A guest's final is in the guest's language (lang), translated from `from`; translated is false
// when the translation failed and text is what was heard (D9). The owner's screens get finals as heard (lang === from).
export type CaptionLine = {
  type: 'caption';
  seq: number;
  kind: CaptionKind;
  lang: string;
  from: string;
  text: string;
  translated: boolean;
  slide: number;
  // 0 for a first send. A final sent again with a higher revision replaces the shown final with the same seq (SW-1149 C4).
  revision: number;
  // The text a translated line was translated from. Sent only while an admin has caption debug on (/admin/translations);
  // the screens then show it beside the translation.
  source?: string;
};

// The room's state, to every guest and the owner's screens. pausedBy is null unless paused; speakerName is null while off.
export type CaptionsState = {
  type: 'captionsState';
  state: CaptionsRunState;
  pausedBy: CaptionsPausedBy | null;
  listening: string[];
  speakerName: string | null;
};

// Hub event "presentationControl" (D41): who holds control of a live presentation. clientId and name are null when no
// phone holds it, and both are set when one does: a holder always has a name, so ownership is decided by clientId alone.
export type PresentationControl = { deckId: string } & (
  { clientId: null; name: null } | { clientId: string; name: string }
);

// TakeControl's answer: the control after the take, and the captions room after it.
export type ControlTaken = { control: PresentationControl; captions: CaptionsState };
