// TS mirrors of the one-phone-in-control wire (D40/D41; sample presentation-control.json).
import type { CaptionsStateSummary } from './captions';

// The `presentationControl` hub event. clientId and name are null when no phone holds control.
export type PresentationControl = { deckId: string; clientId: string | null; name: string | null };

// TakeControl's answer: the control after the take, and the captions room after it.
export type ControlTaken = { control: PresentationControl; captions: CaptionsStateSummary };

// GET /api/presentations rows carry `inControl`: the holder's display name, or null.
export type InControl = string | null;
