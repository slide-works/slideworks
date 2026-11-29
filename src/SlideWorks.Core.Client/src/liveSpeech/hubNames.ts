// The hub names both languages share (L13; sample hub-captions.json). The names test compares these to the sample.
export const HUB_METHODS = {
  sendCaption: 'SendCaption',
  setCaptions: 'SetCaptions',
  takeControl: 'TakeControl',
} as const;

export const HUB_EVENTS = {
  caption: 'caption',
  captionsState: 'captionsState',
  presentationControl: 'presentationControl',
} as const;

// The end of a refused call's error text (the app matches the end, as the SPA's hubErrors.ts does).
export const HUB_REFUSALS = {
  notPresenting: 'Not presenting',
  captionsNotLive: 'captions_not_live',
  badCaption: 'bad_caption',
  notInControl: 'not_in_control',
} as const;

export function isHubRefusal(error: unknown, refusal: string): boolean {
  return error instanceof Error && error.message.endsWith(refusal);
}
