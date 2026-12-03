// The 503 of a busy model lock arrives as the code `live_unavailable`; the client words it (SW-1261 C11). Every other
// refusal is shown as the server worded it.
export const MODELS_BUSY =
  'SlideWorks is busy with another change to the models. Try again in a moment.';

export function refusalText(message: string): string {
  return message === 'live_unavailable' ? MODELS_BUSY : message;
}
